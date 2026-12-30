/** What LibreChat tells an admin about someone's project: never its content. */
export interface OwnedProject {
  id: string;
  name: string;
  createdAt?: string;
  /** People it is shared with by name, who are the ones it can be handed to. */
  people: number;
  /** Groups, roles and everyone, each counting as one. */
  others: number;
}

export interface OwnedProjects {
  /** False on a LibreChat server without these routes. */
  available: boolean;
  projects: OwnedProject[];
  total: number;
}

export interface ProjectPerson {
  id: string;
  name: string;
}

/** Why LibreChat did not hand a project over. */
export type HandOverRefusal =
  'not_found' | 'forbidden' | 'not_member' | 'self' | 'no_projects' | 'limit' | 'busy';

export type HandOverResult = { ok: true } | { ok: false; code: HandOverRefusal };

export interface ProjectListProps {
  userId: string;
  onHandOver: (project: OwnedProject) => void;
  onDelete: (project: OwnedProject) => void;
}

export interface HandOverPanelProps {
  project: OwnedProject;
  ownerId: string;
  ownerName: string;
  onDone: () => void;
}
