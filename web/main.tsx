import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { TripProgress, useDriverLocation } from './TripProgress';
import { PickupDetails, TripSummary } from './RideDetails';
import { DriverDashboard, useAssignment } from './DriverDashboard';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CarFront,
  ChevronRight,
  ChevronLeft,
  CircleHelp,
  History,
  UserRound,
  Users,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  api,
  currentRide,
  places,
  stop,
  locate,
  title,
  date,
  money,
  type Driver,
  type User,
  type Point,
  type Ride,
  type Notice,
  type Nearby,
} from './api';
import { Login, Profile } from './Account';
import { Planner, StopsSummary, type Stops, type Selection } from './Planner';
import MapView from './Map';
import '@fontsource-variable/dm-sans';
import './style.css';

type Page = 'home' | 'trips' | 'detail' | 'inbox' | 'users' | 'drivers' | 'vehicle' | 'assign';
type Modal = 'signup' | 'login' | 'drive' | 'profile' | 'help' | 'cancel';
type Entry = Ride | User | Notice | Driver;
const labels = { trips: 'My trips', inbox: 'Notifications', users: 'Accounts', drivers: 'Available drivers' };
const routes = {
  trips: '/rides',
  inbox: '/riders/me/notifications',
  users: '/users',
  drivers: '/drivers/available',
};
const ongoing = (r: Ride) => ['REQUESTED', 'ASSIGNED', 'IN_PROGRESS'].includes(r.status);

function App() {
  const [user, setUser] = useState<User>();
  const [page, setPage] = useState<Page>('home');
  const [modal, show] = useState<Modal>();
  const [error, fail] = useState('');
  const [pending, setPending] = useState(0);
  const busy = pending > 0;
  const [stops, update] = useState<Stops>({ pickup: stop(places[3]) });
  const [picking, pick] = useState<Selection | null>(null);
  const [ride, select] = useState<Ride>();
  const [activeRide, setActiveRide] = useState<Ride>();
  const [driver, setDriver] = useState<Driver>();
  const [point, track] = useState<Point>();
  const [sharing, share] = useState(false);
  const [items, list] = useState<Entry[]>([]);
  const [number, paginate] = useState(1);
  const [nearby, match] = useState<Nearby[]>([]);
  const [filter, setFilter] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const role = user?.role;
  const driverMode = role === 'DRIVER';
  const admin = role === 'ADMIN';
  const rider = role === 'RIDER';
  const detail = page === 'detail' || page === 'assign';
  const home = page === 'home';
  const displayed = detail ? ride : home && rider ? activeRide : undefined;
  const tracking = useDriverLocation(
    rider && displayed?.driverId && ongoing(displayed) ? displayed.id : undefined,
  );
  const listPage = page in routes ? (page as keyof typeof routes) : null;
  const resume = useRef<(() => void) | undefined>(undefined);
  const actions = useRef(new Map<string, string>());
  const [refresh, reload] = useState(0);
  const assignment = useAssignment(driverMode && !(detail && ride && ongoing(ride)), refresh);
  const mapped = home && driverMode ? assignment?.ride : displayed;
  function message(e: unknown) {
    fail(e instanceof Error ? e.message : 'Please try again.');
  }
  async function run(task: () => Promise<void>) {
    fail('');
    setPending((n) => n + 1);
    try {
      await task();
    } catch (e) {
      message(e);
    } finally {
      setPending((n) => n - 1);
    }
  }
  function open(value?: Modal, afterLogin?: () => void) {
    resume.current = afterLogin;
    fail('');
    show(value);
  }
  function go(value: Page) {
    open();
    pick(null);
    list([]);
    paginate(1);
    setFilter('');
    setPage(value);
    reload((n) => n + 1);
  }
  function logout() {
    actions.current.clear();
    match([]);
    sessionStorage.removeItem('token');
    setUser(undefined);
    setActiveRide(undefined);
    select(undefined);
    setDriver(undefined);
    track(undefined);
    share(false);
    update({ pickup: stop(places[3]) });
    go('home');
  }
  function view(r: Ride) {
    remember(r);
    select(r);
    go('detail');
  }
  function remember(r: Ride) {
    setActiveRide((previous) => (ongoing(r) ? r : previous?.id === r.id ? undefined : previous));
  }
  function signedIn(u: User) {
    const afterLogin = resume.current;
    setUser(u);
    open();
    if (u.role !== 'RIDER') go('home');
    else if (page === 'home')
      run(async () => {
        const result = await currentRide();
        if (result.ride) view(result.ride);
        else afterLogin?.();
      });
  }
  useEffect(() => {
    const expired = () => {
      logout();
      open('login');
      fail('Your session expired. Please log in again.');
    };
    window.addEventListener('expired', expired);
    if (sessionStorage.getItem('token')) run(async () => signedIn(await api<User>('/users/me')));
    return () => window.removeEventListener('expired', expired);
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    let current = true;
    if (!user) return;
    if (listPage || page === 'assign' || (page === 'home' && admin)) {
      const key = listPage ?? (page === 'assign' ? 'drivers' : 'trips');
      const status = filter ? '&status=' + filter : '';
      async function load() {
        const result = await api<{ items: Entry[] }>(routes[key] + '?page=' + number + '&limit=10' + status);
        if (current) list(result.items);
      }
      run(load);
      const timer = setInterval(() => {
        if (!document.hidden && key === 'trips') load().catch(message);
      }, 10000);
      return () => {
        current = false;
        clearInterval(timer);
      };
    }
  }, [page, number, refresh, user, filter]);
  useEffect(() => {
    if (!driverMode || !home) return;
    let current = true;
    run(async () => {
      const profile = await api<Driver>('/drivers/me');
      if (current) setDriver(profile);
    });
    return () => {
      current = false;
    };
  }, [user, home, refresh]);
  useEffect(() => {
    if (!driverMode || !sharing) return;
    let active = true;
    const report = async () => {
      const p = await locate('Location unavailable. Allow location access, then restart sharing from Drive.');
      if (!active) return;
      const location = { latitude: p.latitude, longitude: p.longitude };
      await api('/drivers/me/location', location, 'PATCH');
      if (active) track(location);
    };
    let sending = false;
    const send = () => {
      if (sending) return;
      sending = true;
      report()
        .catch((e) => {
          if (active) {
            share(false);
            message(e);
          }
        })
        .finally(() => {
          sending = false;
        });
    };
    send();
    const interval = setInterval(send, 15000);
    return () => {
      active = false;
      clearInterval(interval);
      track(undefined);
    };
  }, [sharing, user]);
  useEffect(() => {
    if (!displayed || !ongoing(displayed)) return;
    const id = displayed.id;
    let active = true;
    let pending = false;
    const sync = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const fresh = await api<Ride>('/rides/' + id);
        if (active) {
          if (home && !ongoing(fresh)) view(fresh);
          else setCurrent(fresh);
        }
      } catch (e) {
        if (active) message(e);
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(sync, 6000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [page, displayed?.id, displayed?.status]);
  function setCurrent(r: Ride) {
    remember(r);
    select((previous) => (previous?.id === r.id ? r : previous));
    if (page === 'assign' && r.status !== 'REQUESTED') go('detail');
  }
  function transition(action: string, driverId?: string, target = ride) {
    if (!target) return;
    const path = '/rides/' + target.id + '/' + action;
    const id = path + (driverId ?? '');
    const key = actions.current.get(id) ?? crypto.randomUUID();
    actions.current.set(id, key);
    run(async () => view(await api<Ride>(path, driverId ? { driverId } : {}, 'POST', key)));
  }
  function advance(target: Ride) {
    transition(target.status === 'ASSIGNED' ? 'start' : 'complete', undefined, target);
  }
  function entryRow(item: Entry) {
    if ('pickup' in item)
      return (
        <button className="row" key={item.id} onClick={() => view(item)}>
          <span className="icon">
            <CarFront />
          </span>
          <span>
            <b>{item.dropoff.address}</b>
            <small>
              {title(item.status)} · {date(item.createdAt)}
            </small>
          </span>
          <ChevronRight />
        </button>
      );
    if ('eventId' in item)
      return (
        <button
          className="row"
          key={item.eventId}
          onClick={() => run(async () => view(await api<Ride>('/rides/' + item.rideId)))}
        >
          <span className="icon">
            <Bell />
          </span>
          <span>
            <b>Ride · {title(item.status)}</b>
            <small>{date(item.occurredAt)}</small>
          </span>
          <ChevronRight />
        </button>
      );
    if ('email' in item)
      return (
        <div className="row" key={item.id}>
          <span className="icon">
            <UserRound />
          </span>
          <span>
            <b>
              {item.name} · {title(item.role)}
            </b>
            <small>{item.email}</small>
          </span>
        </div>
      );
    const distance = page === 'assign' && nearby.find((n) => n.driverId === item.userId);
    return (
      <div className="row" key={item.userId}>
        <span className="icon">
          <CarFront />
        </span>
        <span>
          <b>{item.user?.name}</b>
          <small>
            {item.vehicle?.plate} {distance && ' · ' + Math.round(distance.distanceMeters) + ' m'}
          </small>
        </span>
        {page === 'assign' && (
          <button disabled={busy} onClick={() => transition('assign', item.userId)}>
            Assign
          </button>
        )}
      </div>
    );
  }
  const rows = (
    <>
      {!items.length && !busy && <p>No records to show.</p>}
      {items.map(entryRow)}
      {(items.length === 10 || number > 1) && (
        <div className="pager">
          <button disabled={number === 1} onClick={() => paginate(number - 1)}>
            <ChevronLeft />
            Previous
          </button>
          <button disabled={items.length < 10} onClick={() => paginate(number + 1)}>
            Next
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  );
  const tripList = (
    <>
      <div className="heading">
        <h2>{admin ? 'Ride dispatch' : driverMode ? 'Your rides' : 'My trips'}</h2>
        <button title="Refresh rides" onClick={() => reload((n) => n + 1)}>
          <RefreshCw />
        </button>
      </div>
      <select
        aria-label="Ride status"
        value={filter}
        onChange={(e) => {
          paginate(1);
          setFilter(e.target.value);
        }}
      >
        <option value="">All rides</option>
        {['REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => (
          <option value={s} key={s}>
            {title(s)}
          </option>
        ))}
      </select>
      {rows}
    </>
  );
  const back = (
    <button className="back" onClick={() => go(page === 'assign' ? 'detail' : 'home')}>
      <ArrowLeft />
      Back
    </button>
  );
  const planner = home && !driverMode && !admin && !displayed;
  const pickupInfo = rider && displayed?.driverId && ongoing(displayed) && (
    <PickupDetails key={displayed.id} rideId={displayed.id} />
  );
  let panel: ReactNode;
  if (home && displayed)
    panel = (
      <>
        <h1>Your current ride</h1>
        <TripProgress status={displayed.status} />
        {pickupInfo}
        <StopsSummary {...displayed} />
        {tracking.indicator}
        <button className="primary" onClick={() => view(displayed)}>
          View ride
          <ArrowRight />
        </button>
      </>
    );
  else if (planner)
    panel = (
      <Planner
        {...{ stops, update, picking, setPicking: pick, run, busy }}
        login={user ? undefined : (resume) => open('login', resume)}
        onRide={view}
      />
    );
  else if (driverMode && home)
    panel = (
      <DriverDashboard
        {...{ driver, assignment, busy, sharing, advance, view }}
        reported={!!point}
        edit={() => go('vehicle')}
        history={() => go('trips')}
        refresh={() => reload((n) => n + 1)}
        toggleSharing={() => {
          fail('');
          share(!sharing);
        }}
        toggleOnline={() =>
          run(async () => {
            const available = !driver?.available;
            const result = await api<Driver>('/drivers/me/availability', { available }, 'PATCH');
            setDriver({ ...driver, ...result });
            share(available);
          })
        }
      />
    );
  else if (home || page === 'trips')
    panel = (
      <>
        {driverMode && back}
        {tripList}
      </>
    );
  else if (page === 'vehicle')
    panel = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => {
            await api('/vehicles/me', values, 'PUT');
            go('home');
          });
        }}
      >
        {back}
        <h1>Vehicle</h1>
        {['make', 'model', 'color', 'plate'].map((k) => (
          <label key={k}>
            {title(k)}
            <input
              name={k}
              required
              maxLength={k === 'plate' ? 16 : k === 'color' ? 30 : 50}
              defaultValue={driver?.vehicle?.[k]}
            />
          </label>
        ))}
        <button className="primary" disabled={busy}>
          Save vehicle
        </button>
      </form>
    );
  else if (detail && ride)
    panel = (
      <>
        {back}
        <h1>{page === 'assign' ? 'Assign a driver' : title(ride.status)}</h1>
        {page === 'detail' && <TripProgress status={ride.status} />}
        {pickupInfo}
        <StopsSummary {...ride} />
        {page === 'assign' ? (
          rows
        ) : (
          <>
            <p>
              {date(ride.createdAt)}{' '}
              <strong>
                {ride.fare && !(rider && ride.status === 'COMPLETED') && money(ride.fare.totalPaise)}
              </strong>
            </p>
            {ride.status === 'REQUESTED' && rider && <p>Waiting for a driver assignment.</p>}
            {tracking.indicator}
            {admin && ride.status === 'REQUESTED' && (
              <button
                className="primary"
                onClick={() =>
                  run(async () => {
                    const { latitude, longitude } = ride.pickup;
                    match(
                      (
                        await api<{ items: Nearby[] }>(
                          `/drivers/nearby?latitude=${latitude}&longitude=${longitude}`,
                        )
                      ).items,
                    );
                    go('assign');
                  })
                }
              >
                Choose driver
                <ArrowRight />
              </button>
            )}
            {driverMode && ongoing(ride) && (
              <button className="primary" disabled={busy} onClick={() => advance(ride)}>
                {ride.status === 'ASSIGNED' ? 'Start ride' : 'Complete ride'}
              </button>
            )}
            {!driverMode && ['ASSIGNED', 'REQUESTED'].includes(ride.status) && (
              <button className="link danger" onClick={() => open('cancel')}>
                Cancel ride
              </button>
            )}
            {rider && ride.status === 'COMPLETED' && <TripSummary key={ride.id} ride={ride} />}
            {rider && !ongoing(ride) && !activeRide && (
              <button
                className="link"
                onClick={() => {
                  const previous = (place: Ride['pickup']) =>
                    place.address === 'Current location' ? { ...place, address: 'Previous location' } : place;
                  update({ pickup: previous(ride.pickup), dropoff: previous(ride.dropoff) });
                  go('home');
                }}
              >
                <RefreshCw />
                Book this route again
              </button>
            )}
          </>
        )}
      </>
    );
  else if (listPage)
    panel = (
      <>
        {back}
        <h1>{labels[listPage]}</h1>
        {rows}
      </>
    );
  const alert = error && (
    <div className="error" role="alert">
      {error}
      <button onClick={() => fail('')} aria-label="Dismiss">
        <X />
      </button>
    </div>
  );
  return (
    <>
      <header>
        <button className="brand" onClick={() => go('home')}>
          <span className="mark" />
          GoVia
        </button>
        <nav>
          <button className={home ? 'selected' : ''} onClick={() => go('home')}>
            <CarFront />
            {admin ? 'Dispatch' : driverMode ? 'Drive' : 'Ride'}
          </button>
          {admin ? (
            <>
              <button onClick={() => go('users')}>
                <Users />
                Users
              </button>
              <button onClick={() => go('drivers')}>Drivers</button>
            </>
          ) : (
            <button
              className={page === 'trips' ? 'selected' : ''}
              onClick={() => (user ? go('trips') : open('login', () => go('trips')))}
            >
              <History />
              My trips
            </button>
          )}
        </nav>
        <div className="right">
          {!user && (
            <button className="desktop" onClick={() => open('drive')}>
              Drive with GoVia
            </button>
          )}
          <button className="desktop" onClick={() => open('help')}>
            <CircleHelp />
            Help
          </button>
          {rider && (
            <button title="Notifications" onClick={() => go('inbox')}>
              <Bell />
            </button>
          )}
          {user ? (
            <button className="account" onClick={() => open('profile')}>
              <UserRound />
              {user.name.split(' ')[0]}
            </button>
          ) : (
            <>
              <button onClick={() => open('login')}>Log in</button>
              <button className="signup" onClick={() => open('signup')}>
                Sign up
              </button>
            </>
          )}
        </div>
      </header>
      <main>
        <MapView
          pickup={
            mapped
              ? mapped.pickup
              : picking?.field === 'pickup'
                ? picking.point
                : planner
                  ? stops.pickup
                  : undefined
          }
          dropoff={
            mapped
              ? mapped.dropoff
              : picking?.field === 'dropoff'
                ? picking.point
                : planner
                  ? stops.dropoff
                  : undefined
          }
          driver={rider ? tracking.point : point}
          picking={!!picking}
          onPoint={planner && picking ? (point) => pick({ ...picking, point }) : undefined}
        />
        <section className="card" key={page} aria-busy={busy}>
          {busy && <div className="progress" />}
          {!modal && alert}
          {!home && assignment?.ride && (
            <button className="assignmentAlert" onClick={() => go('home')}>
              <CarFront />
              {assignment.ride.status === 'ASSIGNED' ? 'Ride assigned' : 'Ride in progress'}
              <ArrowRight />
            </button>
          )}
          {panel}
        </section>
      </main>
      <dialog
        ref={dialog}
        onCancel={() => open()}
        onClick={(e) => {
          if (e.target === dialog.current) open();
        }}
      >
        <div className="dialogContent">
          <button className="close" title="Close" onClick={() => open()}>
            <X />
          </button>
          {modal === 'profile' && user ? (
            <Profile
              user={user}
              done={(updated) => {
                setUser(updated);
                open();
              }}
              {...{ busy, run, logout }}
            />
          ) : modal === 'cancel' ? (
            <>
              <h1>Cancel ride?</h1>
              <p>This will end the booking.</p>
              <button className="primary" disabled={busy} onClick={() => transition('cancel')}>
                Yes, cancel ride
              </button>
              <button className="link" onClick={() => open()}>
                Keep ride
              </button>
            </>
          ) : modal === 'help' ? (
            <>
              <h1>Ride help</h1>
              <h2>Choose a stop</h2>
              <p>
                Search Pune neighborhoods, stations or landmarks, paste coordinates, or select “Choose on map”
                to place and name a pin. Use the arrow for your current location.
              </p>
              <h2>Book and track</h2>
              <p>
                Sign in as a rider, see your fare and confirm your booking. Open My trips to track your ride
                or pay after completion.
              </p>
            </>
          ) : (
            modal && modal !== 'profile' && <Login mode={modal} {...{ busy, run }} done={signedIn} />
          )}
          {modal && alert}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
