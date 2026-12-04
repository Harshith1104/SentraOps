# Sentra Command workflows

| Goal                        | Path                                                                                                                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect a workload          | Create an account and workspace, register an application and service, copy its scoped ingestion key, then send telemetry using the SDK or ingestion endpoint.                                  |
| Inspect an impaired service | Use **Service health** on Overview, pick **Logs** for the service, then open a row to see metadata, its trace, or the service inspector.                                                       |
| Configure topology          | Open **Services**, edit a service and choose **Declared dependencies**. The topology displays incoming and outgoing declarations in the current application and environment scope.             |
| Respond to a signal         | Open **Incident watch**, acknowledge the incident, assign an engineer, run an investigation and inspect its evidence. Record a resolution and review it in Analytics.                          |
| Find a resource             | Press Ctrl or Cmd + K, type two or more characters, use arrow keys to select, then Enter to open the result. Access uses the active workspace membership.                                      |
| Run the simulation          | Open **Demo Lab**, send a fault, wait for the worker receipt and open a detected incident when one appears. Select that service and send healthy samples to observe recovery when rules clear. |
| Review changes              | Choose a deployment from the timeline or deployment list. The inspector shows commit information and recent incidents in the same scope.                                                       |

[Setup and demo commands](../README.md#windows-powershell) · [Demo guide](DEMO_GUIDE.md)
