/** Types partagés de la sauvegarde en ligne (client et serveur). */
export interface CloudProjectSummary {
  id: string;
  localId: string;
  title: string;
  revision: number;
  cardCount: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface CloudRevision {
  revision: number;
  title: string;
  cardCount: number;
  sizeBytes: number;
  createdAt: string;
}

export interface CloudUsage {
  projects: number;
  bytes: number;
  maxProjects: number;
  maxBytes: number;
  maxProjectBytes: number;
}

export interface CloudListResponse {
  projects: CloudProjectSummary[];
  usage: CloudUsage;
}

export interface CloudSaveConflict {
  error: string;
  code: "revision_conflict";
  current: CloudProjectSummary;
}
