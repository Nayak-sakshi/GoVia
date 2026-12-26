import { useEffect, useState } from 'react';
import { CarFront, Printer, RefreshCw } from 'lucide-react';
import { api, money, pay, title, type Fare, type Payment, type Ride } from './api';

type Pickup = {
  driverName: string;
  vehicle: { color: string; make: string; model: string; plate: string };
};

export function PickupDetails({ rideId }: { rideId: string }) {
  const [details, setDetails] = useState<Pickup>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setDetails(undefined);
    api<Pickup>('/rides/' + rideId + '/pickup-details')
      .then((result) => {
        if (current) setDetails(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [rideId, attempt]);
  if (failed)
    return (
      <button className="link" onClick={() => retry((n) => n + 1)}>
        <RefreshCw />
        Retry driver details
      </button>
    );
  if (!details) return <p role="status">Loading driver details…</p>;
  const { driverName, vehicle } = details;
  return (
    <section className="pickupDetails" aria-label="Your driver">
      <div>
        <CarFront />
        <b>{driverName}</b>
      </div>
      <strong>{vehicle.plate}</strong>
      <small>
        {vehicle.color} {vehicle.make} {vehicle.model}
      </small>
    </section>
  );
}

export function FareBreakdown({ fare }: { fare: Fare }) {
  return (
    <>
      <p>
        Base fare <strong>{money(fare.baseFarePaise)}</strong>
      </p>
      <p>
        {(fare.distanceMeters / 1000).toFixed(2)} km straight-line distance{' '}
        <strong>{money(fare.distanceFarePaise)}</strong>
      </p>
    </>
  );
}

export function TripSummary({ ride }: { ride: Ride }) {
  const [payment, setPayment] = useState<Payment>();
  const [pending, setPending] = useState(false);
  const [feedback, notify] = useState('');
  async function request(action: () => Promise<void>) {
    setPending(true);
    notify('');
    try {
      await action();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Payment unavailable. Try again.');
    } finally {
      setPending(false);
    }
  }
  function refresh(confirm = false) {
    return request(async () => {
      const result = await api<Payment>('/rides/' + ride.id + '/payment' + (confirm ? '/confirm' : ''), {});
      setPayment(result);
      if (confirm && result.status === 'PENDING') notify('Capture pending. Check again shortly.');
    });
  }
  useEffect(() => {
    if (ride.fare) void refresh();
  }, [ride.id]);
  if (!ride.fare) return <p>No fare was recorded for this trip.</p>;
  const paid = payment?.status === 'PAID';
  return (
    <section className="tripSummary">
      <div className="printOnly">
        <b>GoVia</b>
        <p>
          Booked {new Date(ride.createdAt).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' })}
        </p>
        <p>From {ride.pickup.address}</p>
        <p>To {ride.dropoff.address}</p>
      </div>
      <h2>{paid ? 'Receipt' : 'Trip summary'}</h2>
      <FareBreakdown fare={ride.fare} />
      <p className="total">
        Total fare <strong>{money(ride.fare.totalPaise)}</strong>
      </p>
      <p>
        Payment <strong>{payment ? title(payment.status) : pending ? 'Checking…' : 'Unavailable'}</strong>
      </p>
      <small>Razorpay test mode · No real charge</small>
      <div className="printOnly">
        <p>Ride ID {ride.id}</p>
        {paid && <p>Payment ID {payment.id}</p>}
      </div>
      <button className="link" onClick={() => window.print()}>
        <Printer />
        Print {paid ? 'receipt' : 'summary'}
      </button>
      {feedback && (
        <p className="feedback" role="status">
          {feedback}
        </p>
      )}
      {!payment && !pending && (
        <button className="link" onClick={() => refresh()}>
          Retry payment details
        </button>
      )}
      {payment?.status === 'PENDING' && (
        <>
          <button
            className="primary"
            disabled={pending}
            onClick={() => request(() => pay(ride, () => refresh(true)))}
          >
            Pay {money(payment.amountPaise)} · Test mode
          </button>
          <button className="link" disabled={pending} onClick={() => refresh(true)}>
            Check payment status
          </button>
        </>
      )}
    </section>
  );
}
