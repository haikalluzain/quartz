export interface Workspace {
  id: string;
  name: string;
  description?: string;
  connectionIds: string[]; // List of saved connection IDs assigned to this workspace
  color?: string;
  createdAt: string;
  updatedAt: string;
}
