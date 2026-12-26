import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CarFront,
  ChevronRight,
  Copy,
  History,
  Navigation,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { currentRide, money, type Driver, type Ride, type Point } from './api';
import { StopsSummary } from './Planner';

// Keep the driver's assignment independent of trip history filters and pagination.
export function useAssignment(enabled: boolean, refresh: number) {
  const [result, setResult] = useState<{ ride: Ride | null; failed: boolean }>();
  useEffect(() => {
    if (!enabled) {
      setResult(undefined);
      return;
    }
    let active = true;
    let inFlight = false;
    async function load() {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try {
        const { ride } = await currentRide();
        if (active) setResult({ ride, failed: false });
      } catch {
        if (active) setResult((last) => ({ ride: last?.ride ?? null, failed: true }));
      } finally {
        inFlight = false;
      }
    }
    void load();
    const timer = setInterval(load, 8000);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, refresh]);
  return enabled ? result : undefined;
}

function CopyStop({ point, label }: { point: Point; label: string }) {
  const [feedback, setFeedback] = useState('');
  const coordinates = point.latitude.toFixed(6) + ', ' + point.longitude.toFixed(6);
  async function copy() {
    try {
      await navigator.clipboard.writeText(coordinates);
      setFeedback('Coordinates copied');
    } catch {
      setFeedback(coordinates);
    }
  }
  return (
    <button className="link copyStop" aria-label={'Copy ' + label + ' coordinates'} onClick={copy}>
      <Copy />
      <span aria-live="polite">{feedback || 'Copy ' + label + ' coordinates'}</span>
    </button>
  );
}

type Props = {
  driver?: Driver;
  assignment: ReturnType<typeof useAssignment>;
  busy: boolean;
  sharing: boolean;
  reported: boolean;
  refresh: () => void;
  edit: () => void;
  history: () => void;
  toggleOnline: () => void;
  toggleSharing: () => void;
  view: (ride: Ride) => void;
  advance: (ride: Ride) => void;
};
export function DriverDashboard({
  driver,
  assignment,
  busy,
  sharing,
  reported,
  refresh,
  edit,
  history,
  toggleOnline,
  toggleSharing,
  view,
  advance,
}: Props) {
  const ride = assignment?.ride;
  const pickup = ride?.status === 'ASSIGNED';
  const online = driver?.available;
  const status = !driver
    ? 'Loading profile…'
    : !driver.vehicle
      ? 'Set up your vehicle'
      : !online
        ? 'You’re offline'
        : !sharing
          ? 'Location paused'
          : !reported
            ? 'Finding your location…'
            : 'Ready for rides';
  const hint = !driver?.vehicle
    ? 'Add your vehicle to start receiving rides.'
    : !online
      ? 'Going online starts location sharing every 15 seconds.'
      : !sharing
        ? 'Resume sharing to keep your position up to date.'
        : 'Keep this tab open while you drive.';
  return (
    <>
      <div className="heading">
        <h1>Drive</h1>
        <div className="driveTools">
          {driver && (
            <span className={'time ' + (online ? '' : 'offline')}>
              <i />
              {online ? 'Online' : 'Offline'}
            </span>
          )}
          <button title="Refresh rides" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
      </div>
      {assignment?.failed && <p role="alert">Couldn’t refresh your assignment. Retrying automatically.</p>}
      {ride ? (
        <div className="assignment">
          <div className="driveStatus" aria-live="polite">
            <div>
              <Navigation />
              {pickup ? 'Head to pickup' : 'On trip'}
            </div>
            <h2>{pickup ? ride.pickup.address : ride.dropoff.address}</h2>
            {ride.fare && (
              <span>
                Trip fare <b>{money(ride.fare.totalPaise)}</b>
              </span>
            )}
          </div>
          <CopyStop
            key={ride.id + ride.status}
            point={pickup ? ride.pickup : ride.dropoff}
            label={pickup ? 'pickup' : 'destination'}
          />
          <StopsSummary {...ride} />
          <button className="primary" disabled={busy || assignment.failed} onClick={() => advance(ride)}>
            {pickup ? 'Start ride' : 'Complete ride'}
            <ArrowRight />
          </button>
          <button className="link" onClick={() => view(ride)}>
            View ride details
            <ChevronRight />
          </button>
        </div>
      ) : (
        <>
          <div className="driveStatus" role="status">
            <div>
              <Radio />
              {!assignment
                ? 'Checking assignments…'
                : assignment.failed
                  ? 'Assignment unavailable'
                  : 'No active ride'}
            </div>
            <h2>{status}</h2>
            {driver && <small>{hint}</small>}
          </div>
          {driver && (
            <button className="row" onClick={edit}>
              <span className="icon">
                <CarFront />
              </span>
              <span>
                <b>
                  {driver.vehicle
                    ? [driver.vehicle.make, driver.vehicle.model].join(' ')
                    : 'Add your vehicle'}
                </b>
                <small>{driver.vehicle?.plate || 'Required to go online'}</small>
              </span>
              <ChevronRight />
            </button>
          )}
        </>
      )}
      {driver?.vehicle && (
        <>
          <button className={ride ? 'link' : 'primary'} disabled={busy} onClick={toggleOnline}>
            {online ? 'Go offline' : 'Go online'}
            <Radio />
          </button>
          {(online || ride || sharing) && (
            <button disabled={busy} className="link" onClick={toggleSharing}>
              <Navigation />
              {sharing ? 'Stop sharing location' : 'Share location every 15s'}
            </button>
          )}
        </>
      )}
      {!ride && (
        <button className="link" onClick={history}>
          <History />
          Trip history
        </button>
      )}
    </>
  );
}
