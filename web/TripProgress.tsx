import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { CarFront, Check, Flag, Radio, RefreshCw, Search } from 'lucide-react';
import type { Point } from './api';

const stages = [
  { status: 'REQUESTED', label: 'Requested', icon: Search },
  { status: 'ASSIGNED', label: 'Assigned', icon: CarFront },
  { status: 'IN_PROGRESS', label: 'On trip', icon: Radio },
  { status: 'COMPLETED', label: 'Arrived', icon: Flag },
];

export function TripProgress({ status }: { status: string }) {
  const current = stages.findIndex((stage) => stage.status === status);
  if (current < 0) return null;
  return (
    <ol className="tripSteps" aria-label="Trip progress">
      {stages.map(({ status, label, icon: Icon }, index) => (
        <li
          key={status}
          aria-current={index === current ? 'step' : undefined}
          className={index < current ? 'passed' : ''}
        >
          <span>{index < current ? <Check /> : <Icon />}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

type Report = Point & { rideId: string; reportedAt: string };
type Stream = { rideId: string; connected: boolean; report?: Report & { receivedAt: number } };

export function useDriverLocation(rideId?: string) {
  const [stream, setStream] = useState<Stream>();
  const [now, tick] = useState(() => performance.now());
  const [attempt, retry] = useState(0);
  useEffect(() => {
    setStream(undefined);
    if (!rideId) return;
    const socket = io('/ride-tracking', { auth: { rideId, token: sessionStorage.getItem('token') } });
    const connection = (connected: boolean) =>
      setStream((previous) => ({
        rideId,
        connected,
        report: previous?.rideId === rideId ? previous.report : undefined,
      }));
    socket.on('connect', () => connection(true));
    socket.on('connect_error', () => connection(false));
    socket.on('disconnect', () => connection(false));
    socket.on('driver.location', ({ data }: { data: Report }) => {
      if (data.rideId !== rideId || !Number.isFinite(Date.parse(data.reportedAt))) return;
      // Server time orders reports. Local elapsed time stays independent of clock skew.
      const receivedAt = performance.now();
      tick(receivedAt);
      setStream((previous) => {
        if (previous?.report && Date.parse(previous.report.reportedAt) >= Date.parse(data.reportedAt))
          return previous;
        return { rideId, connected: true, report: { ...data, receivedAt } };
      });
    });
    const update = () => tick(performance.now());
    const timer = setInterval(update, 5000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [rideId, attempt]);
  const current = rideId && stream?.rideId === rideId ? stream : undefined;
  const report = current?.report;
  const seconds = report ? Math.max(0, Math.floor((now - report.receivedAt) / 1000)) : 0;
  // A driver normally reports every 15 seconds. Hide the marker after three missed reports.
  const fresh = !!current?.connected && !!report && seconds < 45;
  const age =
    seconds < 5 ? 'just now' : seconds < 60 ? seconds + 's ago' : Math.floor(seconds / 60) + ' min ago';
  const description = !current
    ? 'Connecting to driver location'
    : !current.connected
      ? 'Location disconnected'
      : !report
        ? 'Waiting for driver location'
        : fresh
          ? 'Live location'
          : 'Location delayed';
  return {
    point: fresh ? report : undefined,
    indicator: rideId && (
      <div className={'tracking ' + (fresh ? 'live' : '')}>
        <Radio />
        <div>
          <b role="status">{description}</b>
          {report && <small>Updated {age}</small>}
        </div>
        {current && (!current.connected || (report && !fresh)) && (
          <button onClick={() => retry((n) => n + 1)}>
            <RefreshCw />
            Retry
          </button>
        )}
      </div>
    ),
  };
}
