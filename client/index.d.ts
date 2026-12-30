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
    | "group"
    | "manage"
    | "probe"
    | "lobby"
    | "incident"
    | "muteAll";
  category?:
    | "signal_failed"
    | "camera_unavailable"
    | "mic_unavailable"
    | "audio_playback"
    | "video_stalled";
  command?: unknown;
  connection?: string;
  quality?: "poor" | "good" | "excellent" | "lost" | "unknown";
  target?: string;
  practice?: "chorus" | "follow";
  turn?: string;
  takeover?: boolean;
  challenge?: string;
};
export type TeacherBridge = {
  canTeach?: () => boolean;
  participants?: () => Array<{ id: string; name: string }>;
  dock?: (slot: HTMLElement) => () => void;
  sendAudio: (track: MediaStreamTrack) => Promise<() => void>;
  expand: () => void;
  display: (command: Record<string, unknown>) => Promise<unknown>;
  subscribe: (fn: () => void) => () => void;
};
export type ClassroomOptions = {
  preflight?: boolean;
  managementOnly?: boolean;
  waitForStart?: boolean;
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
