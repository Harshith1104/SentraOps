export interface ImpactService {
  _id: string;
  name: string;
  environment: string;
  health: string;
  incident?: { _id: string; title: string };
}
export interface ImpactPath {
  service: ImpactService;
  path: Array<{ _id: string; name: string }>;
}
export interface ImpactAnalysis {
  focus: ImpactService[];
  dependents: ImpactPath[];
  dependencies: ImpactPath[];
  observed: Array<{
    caller: string;
    callee: string;
    traceId: string;
    declared: boolean;
  }>;
  cycle: boolean;
  limited: boolean;
  observedLimited: boolean;
  incident?: { _id: string; title: string };
}
