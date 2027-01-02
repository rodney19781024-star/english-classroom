import { createHmac, randomUUID } from "node:crypto";
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
} from "livekit-server-sdk";

export interface MediaConfig {
  url: string;
  key: string;
  secret: string;
}
export type Seat = { identity: string; teacher: boolean };
export type Command =
  | "inviteClass"
  | "acceptClass"
  | "invite"
  | "mute"
  | "muteAll"
  | "hand"
  | "lower"
  | "decline"
  | "accept";
const camera = TrackSource.CAMERA,
  microphone = TrackSource.MICROPHONE;
export function mediaConfig(
  env: NodeJS.ProcessEnv = process.env,
): MediaConfig | undefined {
  const {
    LIVEKIT_URL: url,
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
  } = env;
  if (
    !url ||
    url !== url.trim() ||
    !key?.trim() ||
    key !== key.trim() ||
    !secret ||
    secret !== secret.trim() ||
    secret.length < 32
  )
    return;
  try {
    const u = new URL(url);
    if (u.username || u.password || u.search || u.hash) return;
    if (
      u.protocol !== "wss:" &&
      !(
        u.protocol === "ws:" &&
        ["127.0.0.1", "localhost"].includes(u.hostname) &&
        env.NODE_ENV !== "production" &&
        env.RELEASE_ENVIRONMENT !== "production"
      )
    )
      return;
    return { url, key, secret };
  } catch {
    return;
  }
}

// The floor holds student cameras and private speech. Only teaching staff
// may subscribe to it. Public speech uses a separate stage microphone.
export class LessonMedia {
  readonly rpc: RoomServiceClient;
  constructor(private readonly config: MediaConfig) {
    this.rpc = new RoomServiceClient(
      config.url.replace(/^ws/, "http"),
      config.key,
      config.secret,
      { requestTimeout: 3, failover: false },
    );
  }
  opaque(...parts: string[]) {
    return createHmac("sha256", this.config.secret)
      .update(JSON.stringify(parts))
      .digest("hex")
      .slice(0, 32);
  }
  room(tenant: string, lesson: string) {
    return "lesson-" + this.opaque("room", tenant, lesson);
  }
  identity(room: string, teacher: boolean, subject: string) {
    return (
      (teacher ? "t-" : "s-") +
      this.opaque(room, teacher ? "teacher" : "student", subject)
    );
  }
  async probe() {
    const id = randomUUID();
    const token = new AccessToken(this.config.key, this.config.secret, {
      identity: "device-" + id,
      ttl: 25,
    });
    token.addGrant({
      room: "probe-" + id,
      roomJoin: true,
      canSubscribe: true,
      canPublish: false,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    return { url: this.config.url, token: await token.toJwt() };
  }
  async viewOnly(room: string, identity: string) {
    const sign = async (stage: boolean) => {
      const token = new AccessToken(this.config.key, this.config.secret, {
        identity,
        ttl: 45,
      });
      token.addGrant({
        roomJoin: true,
        room: room + (stage ? "-stage" : "-floor"),
        canSubscribe: stage,
        canPublish: false,
        canPublishData: false,
        canUpdateOwnMetadata: false,
      });
      return token.toJwt();
    };
    return {
      url: this.config.url,
      teacher: false,
      identity,
      stage: await sign(true),
      floor: await sign(false),
    };
  }
  async join(room: string, seat: Seat) {
    const sign = async (stage: boolean) => {
      const publishing = stage === seat.teacher;
      const token = new AccessToken(this.config.key, this.config.secret, {
        identity: seat.identity,
        ttl: 60,
      });
      token.addGrant({
        roomJoin: true,
        room: room + (stage ? "-stage" : "-floor"),
        canSubscribe: stage || seat.teacher,
        canPublish: publishing,
        canPublishData: false,
        canUpdateOwnMetadata: false,
        ...(publishing
          ? {
              canPublishSources: seat.teacher
                ? [camera, microphone, TrackSource.SCREEN_SHARE_AUDIO]
                : [camera],
            }
          : {}),
      });
      return token.toJwt();
    };
    return {
      url: this.config.url,
      teacher: seat.teacher,
      identity: seat.identity,
      stage: await sign(true),
      floor: await sign(false),
    };
  }
  private breakout(
    room: string,
    id: string,
    team: number,
    grant: string,
    teacher: boolean,
  ) {
    const key = this.opaque("breakout", room, id, String(team));
    return {
      room: "oral-" + key,
      identity:
        (teacher ? "guide-" : "actor-") + this.opaque("actor", key, grant),
    };
  }
  async groupSeat(
    room: string,
    id: string,
    team: number,
    grant: string,
    teacher: boolean,
    role: string,
  ) {
    const seat = this.breakout(room, id, team, grant, teacher);
    const token = new AccessToken(this.config.key, this.config.secret, {
      identity: seat.identity,
      name: role,
      ttl: 30,
    });
    token.addGrant({
      roomJoin: true,
      room: seat.room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
      canPublishSources: [microphone],
    });
    return { token: await token.toJwt(), identity: seat.identity };
  }
  async revokeGroup(
    room: string,
    id: string,
    team: number,
    grant: string,
    teacher: boolean,
  ) {
    const seat = this.breakout(room, id, team, grant, teacher);
    await this.rpc.removeParticipant(seat.room, seat.identity, {
      revokeTokenTs: BigInt(Math.ceil(Date.now() / 1000) + 1),
    });
  }
  classIdentity(room: string, turn: string) {
    return "v-" + this.opaque("class-voice", room, turn);
  }
  async classSpeaker(room: string, turn: string) {
    const identity = this.classIdentity(room, turn);
    const token = new AccessToken(this.config.key, this.config.secret, {
      identity,
      ttl: 60,
    });
    token.addGrant({
      roomJoin: true,
      room: room + "-stage",
      canPublish: true,
      canSubscribe: false,
      canPublishData: false,
      canUpdateOwnMetadata: false,
      canPublishSources: [microphone],
    });
    return { identity, token: await token.toJwt() };
  }
  revokeSpeech(room: string, turn: string) {
    return this.rpc.removeParticipant(
      room + "-stage",
      this.classIdentity(room, turn),
      {
        revokeTokenTs: BigInt(Math.ceil(Date.now() / 1000) + 1),
      },
    );
  }
  setVoice(
    room: string,
    id: string,
    voice:
      | "invited"
      | "accepted"
      | "quiet"
      | "class-invited"
      | "class-accepted",
    turn = "",
    inviter = "",
    visit = "",
    practice = "",
  ) {
    return this.rpc.updateParticipant(room + "-floor", id, {
      attributes: { voice, hand: "", handAt: "", handTicket: "", turn, inviter, visit, practice },
      permission: {
        canSubscribe: false,
        canPublish: true,
        canPublishData: false,
        canUpdateMetadata: false,
        canPublishSources:
          voice === "accepted" ? [camera, microphone] : [camera],
      },
    });
  }
  private checkedUntil = 0;
  private checking?: Promise<boolean>;
  async revocationReady() {
    if (Date.now() < this.checkedUntil) return true;
    // LiveKit acknowledges a timestamped revocation for an absent identity
    // only when revocation is enabled. Never probe an actual lesson or member.
    if (this.checking) return this.checking;
    this.checking = this.rpc
      .removeParticipant(
        "preflight-" + randomUUID(),
        "unused-" + randomUUID(),
        {
          revokeTokenTs: BigInt(Math.ceil(Date.now() / 1000) + 1),
        },
      )
      .then(() => {
        this.checkedUntil = Date.now() + 30000;
        return true;
      })
      .catch(() => false);
    try {
      return await this.checking;
    } finally {
      this.checking = undefined;
    }
  }
  async remove(room: string, id: string) {
    const revokeTokenTs = BigInt(Math.ceil(Date.now() / 1000) + 1);
    return Promise.allSettled(
      ["-stage", "-floor"].map((s) =>
        this.rpc.removeParticipant(room + s, id, { revokeTokenTs }),
      ),
    );
  }
  async notify(room: string, staff = false, topic = "classroom.display.v1", destinations?:string[]) {
    // Invalidation only. A separate authenticated read determines visibility.
    await this.rpc
      .sendData(
        room + (staff ? "-floor" : "-stage"),
        new Uint8Array([1]),
        DataPacket_Kind.RELIABLE,
        { topic, ...(destinations?.length ? {destinationIdentities:destinations} : {}) },
      )
      .catch(() => {});
  }
  async control(
    room: string,
    seat: Seat,
    command: Command,
    allowed: Set<string>,
    target?: string,
    turn?: string,
    visitFor?: (
      instructor: string,
      student: string,
    ) => Promise<string | undefined>,
    practice?: "chorus" | "follow",
    handTicket?: string,
  ) {
    const floor = room + "-floor";
    const quiet = (id: string) => this.setVoice(room, id, "quiet");
    if (seat.teacher) {
      if (command === "muteAll") {
        const peers = await this.rpc.listParticipants(floor);
        await Promise.all(
          peers
            .filter((p) => p.identity.startsWith("s-"))
            .map((p) => quiet(p.identity)),
        );
        return true;
      }
      if (!target || !allowed.has(target)) return false;
      if (command === "invite") {
        const visit = await visitFor?.(seat.identity, target);
        if (!visit) return false;
        const { attributes } = await this.rpc.getParticipant(floor, target);
        if (attributes.voice && attributes.voice !== "quiet") return false;
        if (handTicket && (attributes.hand !== "yes" || attributes.handTicket !== handTicket)) return false;
        await this.setVoice(
          room,
          target,
          "invited",
          randomUUID(),
          seat.identity,
          visit,
          practice,
        );
      } else if (command === "mute") await quiet(target);
      else return false;
    } else {
      const id = seat.identity;
      if (target || !allowed.has(id)) return false;
      if (command === "hand" || command === "lower") {
        const raised = command === "hand";
        if (raised) {
          const { attributes } = await this.rpc.getParticipant(floor, id);
          if (attributes.voice && attributes.voice !== "quiet") return false;
          // A retry of a successful raise must keep its original place.
          if (attributes.hand === "yes" && attributes.handTicket) return true;
        }
        await this.rpc.updateParticipant(floor, id, {
          attributes: {
            hand: raised ? "yes" : "",
            handAt: raised ? String(Date.now()) : "",
            handTicket: raised ? randomUUID() : "",
          },
        });
      } else if (command === "accept" || command === "decline") {
        const attributes = (await this.rpc.getParticipant(floor, id))
          .attributes;
        if (
          !turn ||
          attributes.turn !== turn ||
          !["invited", "accepted"].includes(attributes.voice)
        )
          return false;
        if (command === "accept") {
          if (
            attributes.voice !== "invited" ||
            !attributes.inviter ||
            !attributes.visit ||
            attributes.visit !== (await visitFor?.(attributes.inviter, id))
          )
            return false;
          await this.setVoice(
            room,
            id,
            "accepted",
            turn,
            attributes.inviter,
            attributes.visit,
            attributes.practice,
          );
        } else await quiet(id);
      } else return false;
    }
    return true;
  }
}
