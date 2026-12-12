"""Inspect or provision the dedicated SentraOps Always Free host in Hyderabad."""

import argparse
import ipaddress
import json
import random
import re
import time
import uuid
from pathlib import Path

REGION = "ap-hyderabad-1"
TENANCY = "harshith1104"
SHAPE = "VM.Standard.A1.Flex"
HOST = "sentraops-server"
TAGS = {"sentraops": "free-demo"}
BOOT_GB = 64


def only(items, name):
    matches = [item for item in items if item.display_name == name]
    if len(matches) > 1:
        raise RuntimeError(f"Multiple resources are named {name}. Resolve the ambiguity first.")
    return next(iter(matches), None)


def permitted_sizes(usage, available):
    """Keep aggregate use within a full 31-day Always Free allocation."""
    if usage["storage"] + BOOT_GB > 200 or available["storage"] < BOOT_GB:
        return []
    return [
        (cpus, memory) for cpus, memory in [(2, 12), (1, 6)]
        if usage["cpu"] + cpus <= 2 and usage["memory"] + memory <= 12
        and available["cpu"] >= cpus and available["memory"] >= memory
    ]


def cloud(args):
    import oci

    config = oci.config.from_file(profile_name=args.profile)
    if config["region"] != REGION:
        raise RuntimeError("The OCI profile must be configured for Hyderabad.")
    signer = oci.auth.signers.SecurityTokenSigner(
        Path(config["security_token_file"]).expanduser().read_text(encoding="utf-8").strip(),
        oci.signer.load_private_key_from_file(config["key_file"]),
    )
    clients = {"signer": signer, "timeout": (6, 45), "retry_strategy": oci.retry.NoneRetryStrategy()}
    identity = oci.identity.IdentityClient(config, **clients)
    compute = oci.core.ComputeClient(config, **clients)
    network = oci.core.VirtualNetworkClient(config, **clients)
    block = oci.core.BlockstorageClient(config, **clients)
    limits = oci.limits.LimitsClient(config, **clients)
    m = oci.core.models
    root = config["tenancy"]

    def listing(operation, *operands, **options):
        return oci.pagination.list_call_get_all_results(operation, *operands, **options).data

    if identity.get_tenancy(root).data.name.casefold() != TENANCY:
        raise RuntimeError("The authenticated tenancy does not match SentraOps.")
    if not any(row.is_home_region and row.region_name == REGION
               for row in identity.list_region_subscriptions(root).data):
        raise RuntimeError("Hyderabad is not the tenancy's home region.")
    ads = [row.name for row in identity.list_availability_domains(root).data]
    if len(ads) != 1 or not ads[0].endswith("AD-1"):
        raise RuntimeError("Expected the single Hyderabad availability domain.")
    ad = ads[0]
    compartments = [root] + [
        row.id for row in listing(identity.list_compartments, root,
                                  compartment_id_in_subtree=True, access_level="ANY")
        if row.lifecycle_state == "ACTIVE"
    ]

    def instances():
        return [
            row for compartment in compartments for row in listing(compute.list_instances, compartment)
            if row.lifecycle_state not in {"TERMINATED", "TERMINATING"}
        ]

    current = instances()
    existing = only(current, HOST)
    vcns = [row for compartment in compartments for row in listing(network.list_vcns, compartment)
            if row.lifecycle_state != "TERMINATED"]
    subnets = [row for compartment in compartments for row in listing(network.list_subnets, compartment)
               if row.lifecycle_state != "TERMINATED"]
    shapes = listing(compute.list_shapes, root, availability_domain=ad)
    a1_listed = any(row.shape == SHAPE for row in shapes)
    subscriptions = oci.tenant_manager_control_plane.SubscriptionClient(config, **clients)
    try:
        subscription_services = sorted({
            row.service_name for row in listing(subscriptions.list_subscriptions, compartment_id=root)
            if row.service_name
        })
    except oci.exceptions.ServiceError as error:
        if error.status not in {400, 401, 403, 404}:
            raise
        subscription_services = None

    def boot_volumes():
        return [row for compartment in compartments
                for row in listing(block.list_boot_volumes, availability_domain=ad, compartment_id=compartment)
                if row.lifecycle_state not in {"TERMINATED", "TERMINATING"}]

    boot = boot_volumes()
    volumes = [row for compartment in compartments for row in listing(block.list_volumes, compartment_id=compartment)
               if row.lifecycle_state not in {"TERMINATED", "TERMINATING"}]
    public_ips = [
        row for compartment in compartments
        for scope, options in [("REGION", {}), ("AVAILABILITY_DOMAIN", {"availability_domain": ad})]
        for row in listing(network.list_public_ips, scope, compartment, **options)
    ]
    quotas = {
        metric: limits.get_resource_availability(service, limit, root, availability_domain=ad).data
        for metric, service, limit in [
            ("cpu", "compute", "standard-a1-core-count"),
            ("memory", "compute", "standard-a1-memory-count"),
            ("storage", "block-storage", "total-storage-gb"),
        ]
    }
    observed_storage = sum(row.size_in_gbs for row in boot + volumes)
    usage = {key: value.used for key, value in quotas.items()}
    available = {key: value.available for key, value in quotas.items()}
    usage["storage"] = max(usage["storage"], observed_storage)
    sizes = permitted_sizes(usage, available)
    print(json.dumps({
        "tenancy": TENANCY, "region": REGION, "instances": len(current), "vcns": len(vcns),
        "subnets": len(subnets), "a1Listed": a1_listed, "subscriptionServices": subscription_services,
        "bootVolumes": len(boot), "blockVolumes": len(volumes), "publicIps": len(public_ips),
        "allocated": usage, "available": available, "eligibleSizes": sizes,
        "sentraopsState": existing.lifecycle_state if existing else None,
    }), flush=True)

    if not args.apply:
        return
    if not args.free_tier_confirmed or not args.ssh_cidr or not args.public_key:
        raise RuntimeError("Apply requires confirmed Free Tier status, a restricted SSH /32 and a public key.")
    ssh_cidr = ipaddress.IPv4Network(args.ssh_cidr)
    if ssh_cidr.prefixlen != 32 or not ssh_cidr.network_address.is_global:
        raise RuntimeError("SSH requires one public operator IPv4 address as a /32.")
    if args.public_key.suffix != ".pub":
        raise RuntimeError("Provide an SSH public key file.")
    key = args.public_key.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/=]+(?: [^\r\n]*)?", key):
        raise RuntimeError("Expected one OpenSSH Ed25519 public key.")

    if usage["cpu"] > 2 or usage["memory"] > 12 or usage["storage"] > 200:
        raise RuntimeError("The current allocation exceeds the SentraOps Always Free limits.")
    if not existing and not sizes:
        raise RuntimeError("No eligible CPU, memory or boot storage capacity in the free allocation.")
    if not a1_listed:
        raise RuntimeError("A1 is not available in the selected domain.")
    images = listing(compute.list_images, root, shape=SHAPE, operating_system="Canonical Ubuntu",
                     operating_system_version="24.04", lifecycle_state="AVAILABLE")
    image = next((row for row in images if not row.compartment_id
                  and row.display_name.startswith("Canonical-Ubuntu-24.04-")), None)
    if not image:
        raise RuntimeError("No Oracle platform Ubuntu 24.04 image compatible with A1 was found.")
    vcn = only(vcns, "sentraops-vcn")
    if not vcn:
        if existing or len(vcns) >= 2:
            raise RuntimeError("A separate SentraOps VCN is unavailable within the free limit.")
        vcn = network.create_vcn(m.CreateVcnDetails(
            compartment_id=root, display_name="sentraops-vcn", cidr_blocks=["10.0.0.0/16"],
            freeform_tags=TAGS,
        )).data
        vcn = oci.wait_until(network, network.get_vcn(vcn.id), "lifecycle_state", "AVAILABLE", max_wait_seconds=90).data
    if vcn.compartment_id != root or "10.0.0.0/16" not in vcn.cidr_blocks:
        raise RuntimeError("The named VCN does not match the dedicated root-compartment network.")
    ingress = [
        m.IngressSecurityRule(protocol="6", source=source, source_type="CIDR_BLOCK",
                              tcp_options=m.TcpOptions(destination_port_range=m.PortRange(min=port, max=port)))
        for port, source in [(22, str(ssh_cidr)), (80, "0.0.0.0/0"), (443, "0.0.0.0/0")]
    ]
    expected_rules = {(22, str(ssh_cidr)), (80, "0.0.0.0/0"), (443, "0.0.0.0/0")}
    subnet = only(listing(network.list_subnets, root, vcn_id=vcn.id), "sentraops-public-subnet")
    if not subnet:
        if existing:
            raise RuntimeError("The existing server must have its associated subnet reviewed first.")
        gateways = [row for row in listing(network.list_internet_gateways, root, vcn_id=vcn.id)
                    if row.lifecycle_state == "AVAILABLE" and row.is_enabled]
        gateway = gateways[0] if len(gateways) == 1 else None
        if not gateway:
            gateway = network.create_internet_gateway(m.CreateInternetGatewayDetails(
                compartment_id=root, vcn_id=vcn.id, display_name="sentraops-igw", is_enabled=True,
                freeform_tags=TAGS,
            )).data
            gateway = oci.wait_until(network, network.get_internet_gateway(gateway.id),
                                     "lifecycle_state", "AVAILABLE", max_wait_seconds=90).data
        route = only(listing(network.list_route_tables, root, vcn_id=vcn.id), "sentraops-public-route")
        if not route:
            route = network.create_route_table(m.CreateRouteTableDetails(
                compartment_id=root, vcn_id=vcn.id, display_name="sentraops-public-route",
                route_rules=[m.RouteRule(destination="0.0.0.0/0", destination_type="CIDR_BLOCK",
                                         network_entity_id=gateway.id)], freeform_tags=TAGS,
            )).data
        rules = only(listing(network.list_security_lists, root, vcn_id=vcn.id), "sentraops-public-ingress")
        if not rules:
            rules = network.create_security_list(m.CreateSecurityListDetails(
                compartment_id=root, vcn_id=vcn.id, display_name="sentraops-public-ingress",
                ingress_security_rules=ingress, egress_security_rules=[
                    m.EgressSecurityRule(protocol="all", destination="0.0.0.0/0", destination_type="CIDR_BLOCK")
                ], freeform_tags=TAGS,
            )).data
        subnet = network.create_subnet(m.CreateSubnetDetails(
            compartment_id=root, vcn_id=vcn.id, display_name="sentraops-public-subnet",
            cidr_block="10.0.0.0/24", route_table_id=route.id, security_list_ids=[rules.id],
            prohibit_public_ip_on_vnic=False, freeform_tags=TAGS,
        )).data
        subnet = oci.wait_until(network, network.get_subnet(subnet.id), "lifecycle_state",
                                "AVAILABLE", max_wait_seconds=90).data
    route = network.get_route_table(subnet.route_table_id).data
    if subnet.prohibit_public_ip_on_vnic or subnet.cidr_block != "10.0.0.0/24":
        raise RuntimeError("The named subnet does not match the public IPv4 design.")
    default = [rule for rule in route.route_rules if rule.destination == "0.0.0.0/0"]
    if len(default) != 1 or not default[0].network_entity_id.startswith("ocid1.internetgateway."):
        raise RuntimeError("The named subnet has no default Internet Gateway route.")
    if not network.get_internet_gateway(default[0].network_entity_id).data.is_enabled:
        raise RuntimeError("The named subnet's Internet Gateway is disabled.")
    actual_rules = set()
    for rules_id in subnet.security_list_ids:
        for rule in network.get_security_list(rules_id).data.ingress_security_rules:
            ports = rule.tcp_options.destination_port_range if rule.tcp_options else None
            if rule.protocol != "6" or not ports or ports.min != ports.max:
                raise RuntimeError("The named subnet has broader ingress than the SentraOps policy.")
            actual_rules.add((ports.min, rule.source))
    if actual_rules != expected_rules:
        raise RuntimeError("The named subnet does not match the exact SSH, HTTP and HTTPS ingress.")

    if not existing:
        attempts = (sizes + [sizes[-1]])[:args.capacity_attempts]
        for index, (cpus, memory) in enumerate(attempts):
            if index:
                time.sleep(18 * index + random.uniform(0, 5))
            existing = only(instances(), HOST)
            if existing:
                break
            if {row.id for row in boot_volumes()} != {row.id for row in boot}:
                raise RuntimeError("Boot volume inventory changed during provisioning. Reconcile it before another attempt.")
            try:
                existing = compute.launch_instance(m.LaunchInstanceDetails(
                    compartment_id=root, availability_domain=ad, display_name=HOST, shape=SHAPE,
                    shape_config=m.LaunchInstanceShapeConfigDetails(memory_in_gbs=memory, ocpus=cpus),
                    source_details=m.InstanceSourceViaImageDetails(
                        image_id=image.id, boot_volume_size_in_gbs=BOOT_GB, boot_volume_vpus_per_gb=10,
                    ),
                    create_vnic_details=m.CreateVnicDetails(subnet_id=subnet.id, assign_public_ip=True),
                    metadata={"ssh_authorized_keys": key}, freeform_tags=TAGS,
                ), opc_retry_token=str(uuid.uuid4())).data
                break
            except oci.exceptions.ServiceError as error:
                if error.code != "OutOfHostCapacity" and not re.search(
                    r"out of (host )?capacity", error.message, re.IGNORECASE
                ):
                    raise
                print(f"OCI capacity unavailable for A1 {cpus} OCPU / {memory} GB.", flush=True)
        if not existing:
            raise RuntimeError("Oracle capacity unavailable after the bounded A1 attempts. Re-run after capacity changes.")
    if existing.shape != SHAPE or existing.availability_domain != ad:
        raise RuntimeError("The existing server is outside the documented A1 design.")
    if existing.shape_config.ocpus > 2 or existing.shape_config.memory_in_gbs > 12:
        raise RuntimeError("The existing server exceeds the SentraOps Always Free sizing.")
    if existing.lifecycle_state not in {"PROVISIONING", "STARTING", "RUNNING"}:
        raise RuntimeError("The existing server must be running. Its state was left intact.")
    instance = oci.wait_until(compute, compute.get_instance(existing.id), "lifecycle_state",
                              "RUNNING", max_wait_seconds=180).data
    attachments = [row for row in listing(compute.list_vnic_attachments, instance.compartment_id,
                                          instance_id=instance.id) if row.lifecycle_state == "ATTACHED"]
    if len(attachments) != 1:
        raise RuntimeError("Confirm the server has a single attached interface before deploying.")
    vnic = network.get_vnic(attachments[0].vnic_id).data
    if vnic.subnet_id != subnet.id or vnic.nsg_ids:
        raise RuntimeError("The VM's interface has an unexpected subnet or security group.")
    if not vnic.public_ip:
        private = next(row for row in listing(network.list_private_ips, vnic_id=vnic.id) if row.is_primary)
        public = network.create_public_ip(m.CreatePublicIpDetails(
            compartment_id=instance.compartment_id, lifetime="EPHEMERAL", private_ip_id=private.id,
        )).data.ip_address
    else:
        public = vnic.public_ip
    print(json.dumps({"host": HOST, "publicIPv4": public, "state": instance.lifecycle_state}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", default="SENTRAOPS")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--free-tier-confirmed", action="store_true")
    parser.add_argument("--ssh-cidr")
    parser.add_argument("--public-key", type=Path)
    parser.add_argument("--capacity-attempts", type=int, choices=range(1, 4), default=3)
    arguments = parser.parse_args()
    try:
        cloud(arguments)
    except Exception as exc:
        code = getattr(exc, "code", None)
        if code:
            parser.exit(1, f"OCI rejected the request ({code}). Check account permissions and quotas.\n")
        if isinstance(exc, RuntimeError):
            parser.exit(1, f"{exc}\n")
        parser.exit(1, f"{type(exc).__name__}: request could not be completed. Inspect before retrying.\n")
