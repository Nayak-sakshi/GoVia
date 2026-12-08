import { RideStatus } from '../../infrastructure/database/generated/client.js';

export const rideTransitions = {
  start: { from: [RideStatus.ASSIGNED], to: RideStatus.IN_PROGRESS },
  complete: { from: [RideStatus.IN_PROGRESS], to: RideStatus.COMPLETED },
  cancel: { from: [RideStatus.REQUESTED, RideStatus.ASSIGNED], to: RideStatus.CANCELLED },
} satisfies Record<string, { from: RideStatus[]; to: RideStatus }>;

export type RideAction = keyof typeof rideTransitions;

export const activeDriverStatuses: RideStatus[] = [RideStatus.ASSIGNED, RideStatus.IN_PROGRESS];
