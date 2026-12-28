export type RoomCommand = {
  action:
    | "join"
    | "leave"
    | "pulse"
    | "interrupted"
    | "hand"
    | "lower"
    | "invite"
    | "inviteClass"
    | "acceptClass"
    | "accept"
    | "decline"
    | "mute"
    | "display"
    | "muteAll";
  command?: unknown;
  connection?: string;
  target?: string;
  turn?: string;
  takeover?: boolean;
  challenge?: string;
};
export type TeacherBridge = {
  sendAudio: (track: MediaStreamTrack) => Promise<() => void>;
  expand: () => void;
  display: (command: Record<string, unknown>) => Promise<unknown>;
  subscribe: (fn: () => void) => () => void;
};
export type ClassroomOptions = {
  onTeacher?: (bridge: TeacherBridge | undefined) => void;
  request: (command: RoomCommand) => Promise<unknown>;
  onClosed?: () => void;
  title?: string;
};
export function openClassroom(options: ClassroomOptions): () => void;

export function connectMedia(
  room: import("livekit-client").Room,
  url: string,
  token: string,
): Promise<void>;
