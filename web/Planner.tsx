import { useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  MapPin,
  Navigation,
  Plane,
  ShoppingBag,
  TrainFront,
  X,
  MapPinned,
  ArrowLeft,
  CarFront,
} from 'lucide-react';
import { api, locate, money, places, stop, type Place, type Fare, type Ride } from './api';
import { searchPlaces } from './search';
import { FareBreakdown } from './RideDetails';

export type Stops = { pickup?: Place; dropoff?: Place };
type Field = 'pickup' | 'dropoff';
export type Selection = { field: Field; point?: Place };
export function Planner({
  stops,
  update,
  picking,
  setPicking,
  login,
  onRide,
  run,
  busy,
}: {
  stops: Stops;
  update: (stops: Stops) => void;
  picking: Selection | null;
  setPicking: (selection: Selection | null) => void;
  login?: (resume: () => void) => void;
  onRide: (ride: Ride) => void;
  run: (task: () => Promise<void>) => void;
  busy: boolean;
}) {
  const [field, focus] = useState<Field | null>(null);
  const [query, search] = useState('');
  const [active, highlight] = useState(-1);
  const [fare, quote] = useState<Fare>();
  const [key, newKey] = useState('');
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const { pickup, dropoff } = stops;
  function choose(point: Place, target: Field) {
    update({ ...stops, [target]: stop(point) });
    focus(null);
    setPicking(null);
    search('');
    quote(undefined);
  }
  const suggestions = field ? searchPlaces(query) : places.slice(0, 3);
  function estimate() {
    if (!pickup || !dropoff) {
      inputs.current[pickup ? 'dropoff' : 'pickup']?.focus();
      return;
    }
    const fetchEstimate = () =>
      run(async () => {
        const result = await api<Fare>('/pricing/estimate', { pickup, dropoff });
        quote(result);
        newKey(crypto.randomUUID());
      });
    if (login) return login(fetchEstimate);
    fetchEstimate();
  }
  if (fare && pickup && dropoff)
    return (
      <>
        <button className="back" onClick={() => quote(undefined)}>
          <ArrowLeft />
          Edit trip
        </button>
        <h1>Review ride</h1>
        <StopsSummary pickup={pickup} dropoff={dropoff} />
        <div className="fare">
          <CarFront />
          <strong>GoVia</strong>
          <b>{money(fare.totalPaise)}</b>
        </div>
        <FareBreakdown fare={fare} />
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const ride = await api<Ride>(
                '/rides',
                { pickup, dropoff, expectedTotalPaise: fare.totalPaise },
                'POST',
                key,
              );
              onRide(ride);
            })
          }
        >
          Book ride · {money(fare.totalPaise)}
          <ArrowRight />
        </button>
      </>
    );
  if (picking)
    return (
      <>
        <button className="back" onClick={() => setPicking(null)}>
          <ArrowLeft />
          Back
        </button>
        <h1>Set {picking.field === 'pickup' ? 'pickup' : 'destination'}</h1>
        {picking.point ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const address = String(new FormData(event.currentTarget).get('label')).trim();
              if (picking.point)
                choose({ ...picking.point, address: address || picking.point.address }, picking.field);
            }}
          >
            <p>{picking.point.address} · Tap the map to adjust.</p>
            <label>
              Pin name (optional)
              <input name="label" maxLength={64} placeholder="Nearby landmark or entrance" />
            </label>
            <button className="primary">
              Confirm {picking.field === 'pickup' ? 'pickup' : 'destination'}
              <ArrowRight />
            </button>
          </form>
        ) : (
          <p>Tap the map to place your pin.</p>
        )}
      </>
    );
  return (
    <>
      <div className="heading">
        <h1>Where to?</h1>
        <span className="time">
          <i />
          Ride now
        </span>
      </div>
      <fieldset disabled={busy} className="inputs">
        {(['pickup', 'dropoff'] as const).map((f) => (
          <div key={f} className="location">
            <i className={f} />
            <input
              ref={(el) => {
                inputs.current[f] = el;
              }}
              disabled={busy}
              aria-label={f === 'pickup' ? 'Pickup' : 'Destination'}
              role="combobox"
              aria-expanded={field === f}
              aria-controls={field === f ? 'matches' : undefined}
              aria-autocomplete="list"
              aria-activedescendant={field === f && active >= 0 ? 'match-' + active : undefined}
              autoComplete="off"
              value={field === f ? query : stops[f]?.address || ''}
              placeholder={f === 'pickup' ? 'Enter pickup location' : 'Enter destination'}
              onFocus={(e) => {
                focus(f);
                highlight(-1);
                search('');
                e.target.select();
              }}
              onChange={(e) => {
                focus(f);
                highlight(-1);
                search(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  focus(null);
                  e.currentTarget.blur();
                  return;
                }
                if (field !== f || !suggestions.length) return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const next =
                    e.key === 'ArrowDown'
                      ? (active + 1) % suggestions.length
                      : active <= 0
                        ? suggestions.length - 1
                        : active - 1;
                  highlight(next);
                  document.getElementById('match-' + next)?.scrollIntoView({ block: 'nearest' });
                }
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  choose(suggestions[Math.max(active, 0)], f);
                  e.currentTarget.blur();
                }
              }}
            />
            {field === f ? (
              <button title="Close search" onClick={() => focus(null)}>
                <X />
              </button>
            ) : f === 'pickup' ? (
              <button title="Use current location" onClick={() => run(async () => choose(await locate(), f))}>
                <Navigation className="navArrow" />
              </button>
            ) : (
              dropoff && (
                <button title="Clear destination" onClick={() => update({ pickup })}>
                  <X />
                </button>
              )
            )}
          </div>
        ))}
        <button
          className="swap"
          title="Swap pickup and destination"
          onClick={() => {
            update({ pickup: dropoff, dropoff: pickup });
            focus(null);
          }}
        >
          <ArrowUpDown />
        </button>
      </fieldset>
      {field ? (
        <div className="searchOptions">
          <button
            onClick={() => {
              setPicking({ field });
              focus(null);
            }}
          >
            <MapPinned />
            Choose on map
          </button>
          <button onClick={() => run(async () => choose(await locate(), field))}>
            <Navigation />
            Use my location
          </button>
        </div>
      ) : (
        <button className="primary" disabled={busy} onClick={estimate}>
          See prices
          <ArrowRight />
        </button>
      )}
      <div className="sectionHeading">{field ? 'Search results' : 'Popular destinations'}</div>
      <div
        className="suggestions"
        role={field ? 'listbox' : undefined}
        id="matches"
        aria-label={field ? 'Matching locations' : undefined}
      >
        {suggestions.map((p, index) => {
          const Icon = [Plane, TrainFront, ShoppingBag][places.indexOf(p)] || MapPin;
          return (
            <button
              disabled={busy}
              className="row"
              id={'match-' + index}
              role={field ? 'option' : undefined}
              aria-selected={field ? index === active : undefined}
              onMouseDown={(e) => e.preventDefault()}
              key={p.address}
              onClick={() => choose(p, field ?? 'dropoff')}
            >
              <span className="icon">
                <Icon />
              </span>
              <span>
                <b>{p.address}</b>
                <small>{p.area}</small>
              </span>
              <ArrowUpRight />
            </button>
          );
        })}
      </div>
      {!suggestions.length && (
        <p role="status">
          No matches. Try a Pune neighborhood, paste latitude and longitude, or choose on the map.
        </p>
      )}
    </>
  );
}
export function StopsSummary({ pickup, dropoff }: Required<Stops>) {
  return (
    <div className="summary">
      <div>
        <i className="pickup" />
        {pickup.address}
      </div>
      <div>
        <i className="dropoff" />
        {dropoff.address}
      </div>
    </div>
  );
}
