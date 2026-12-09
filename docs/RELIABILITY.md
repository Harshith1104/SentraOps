# Sentra Reliability

Reliability objectives apply to one registered service and its environment. Engineers can create and revise objectives, and workspace members can review the measurements. The Demo Lab seeds a simulated inventory request objective.

An availability objective counts each recorded HTTP response below 500 as good. A latency objective counts each request at or below the configured threshold as good. Measurements include observations by event timestamp, use the existing ingestion deduplication key and exclude observations outside the objective revision or rolling window. A new revision starts its measurement at the saved time. Missing or insufficient data yields unavailable SLI and budget values.

Allowed bad requests equal eligible requests multiplied by one minus the target fraction. Burn rate and budget consumption divide observed bad requests by that allowance over their respective windows. Remaining budget is floored at zero. The alert pairs are 5 and 60 minutes at 14.4×, and 30 and 360 minutes at 6×. Both parts of a pair require enough eligible requests and must reach the threshold. A pair whose long window exceeds the configured objective window is inactive.

The worker checks enabled objectives from the existing monitoring tick and enqueues lower-priority checks than telemetry. MongoDB uses the service/time index to aggregate exact counts into at most 12 bins for the selected objective. Alert checks read up to six rolling hours and produce one notification per active episode using the existing notification deduplication key. The episode can link to a contemporaneous incident for the same service and environment. Missing data does not close an alert. A later sufficient, normal measurement closes it.

No request events enter the frontend for the trend. Each interval is represented by aggregate counts. Large or slow datastore scans time out and surface an unavailable measurement. A high-volume deployment should measure whether interval rollups are warranted before adding them.
