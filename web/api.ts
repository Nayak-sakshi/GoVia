export type Point = { latitude: number; longitude: number };
export type Place = Point & { address: string };
export type Trip = { pickup: Place; dropoff: Place };
export type User = { id: string; name: string; email: string; role: 'DRIVER' | 'RIDER' | 'ADMIN' };
export type Fare = {
  totalPaise: number;
  distanceMeters: number;
  baseFarePaise: number;
  distanceFarePaise: number;
};
export type Ride = Trip & {
  id: string;
  status: string;
  createdAt: string;
  fare: Fare | null;
  driverId: string | null;
};
export type Driver = { userId: string; available: boolean; vehicle?: Record<string, string>; user?: User };
export type Notice = { eventId: string; rideId: string; status: string; occurredAt: string };
export type Payment = {
  id: string;
  status: string;
  amountPaise: number;
  currency: string;
};
type Order = Pick<Payment, 'amountPaise' | 'currency'> & { keyId: string; orderId: string };
export type Nearby = { driverId: string; distanceMeters: number };

export async function api<T>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
  key?: string,
): Promise<T> {
  const token = sessionStorage.getItem('token');
  const response = await fetch('/api/v1' + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(key && { 'Idempotency-Key': key }),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Cannot reach the GoVia API. Please try again.');
  const result = await response.json();
  if (!response.ok) {
    if (
      response.status === 401 &&
      token &&
      token === sessionStorage.getItem('token') &&
      path != '/auth/login'
    ) {
      sessionStorage.removeItem('token');
      window.dispatchEvent(new Event('expired'));
    }
    if (response.status === 429)
      throw Error('Too many attempts. Retry in ' + response.headers.get('Retry-After') + ' seconds.');
    throw Error(result.data?.details?.[0]?.messages?.[0] || result.message);
  }
  return result.data;
}
export const money = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const title = (status: string) =>
  status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');
export const date = (value: string) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
export const pin = (point: Point): Place => ({
  ...point,
  address: point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5),
});
export const currentRide = () => api<{ ride: Ride | null }>('/rides/active');

export function locate(
  unavailable = 'Location unavailable. Allow location access or choose a point on the map.',
): Promise<Place> {
  if (!navigator.geolocation) return Promise.reject(Error(unavailable));
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          ...pin({ latitude: coords.latitude, longitude: coords.longitude }),
          address: 'Current location',
        }),
      () => reject(Error(unavailable)),
      { enableHighAccuracy: true, timeout: 12000 },
    ),
  );
}
export const places = [
  ['Pune International Airport', 'Lohegaon, Pune', 18.5793, 73.9089],
  ['Pune Railway Station', 'Agarkar Nagar, Pune', 18.5288, 73.8744],
  ['Phoenix Marketcity', 'Viman Nagar, Pune', 18.5621, 73.9167],
  ['Shivajinagar', 'Pune, Maharashtra', 18.5308, 73.8475],
  ['Koregaon Park', 'North Main Road, Pune', 18.5362, 73.894],
  ['Shaniwar Wada', 'Shaniwar Peth, Pune', 18.5195, 73.8553],
  ['FC Road', 'Deccan Gymkhana, Pune', 18.5228, 73.8411],
  ['JM Road', 'Shivajinagar, Pune', 18.5237, 73.8467],
  ['Pavilion Mall', 'Senapati Bapat Road, Pune', 18.534, 73.829],
  ['Aga Khan Palace', 'Kalyani Nagar, Pune', 18.5524, 73.9015],
  ['Swargate', 'Pune, Maharashtra', 18.5018, 73.8636],
  ['Kothrud', 'Pune, Maharashtra', 18.5074, 73.8077],
  ['Baner', 'Pune, Maharashtra', 18.559, 73.7868],
  ['Hinjawadi', 'Pune, Maharashtra', 18.5913, 73.7389],
  ['Hadapsar', 'Pune, Maharashtra', 18.5089, 73.926],
  ['Wakad', 'Pimpri-Chinchwad', 18.599, 73.764],
  ['Magarpatta City', 'Hadapsar, Pune', 18.516, 73.927],
  ['Aundh', 'Pune, Maharashtra', 18.559, 73.807],
  ['Kharadi', 'Pune, Maharashtra', 18.553, 73.949],
  ['Viman Nagar', 'Pune, Maharashtra', 18.5677, 73.9143],
  ['Camp', 'Pune, Maharashtra', 18.513, 73.879],
  ['Deccan Gymkhana', 'Pune, Maharashtra', 18.516, 73.841],
  ['Bund Garden', 'Sangamvadi, Pune', 18.541, 73.882],
  ['Dagdusheth Ganpati', 'Budhwar Peth, Pune', 18.5164, 73.8561],
  ['Saras Baug', 'Pune, Maharashtra', 18.5015, 73.852],
  ['University of Pune', 'Ganeshkhind, Pune', 18.5544, 73.8255],
  ['Pune City Centre', 'Pune, Maharashtra', 18.5204, 73.8567],
].map(([address, area, latitude, longitude]) => ({
  address: String(address),
  area: String(area),
  latitude: Number(latitude),
  longitude: Number(longitude),
}));
export function stop({ address, latitude, longitude }: Place): Place {
  return { address, latitude, longitude };
}

type Checkout = new (options: object) => { open(): void };
export async function pay(ride: Ride, verify: () => void) {
  const order = await api<Order>('/rides/' + ride.id + '/payment/checkout', {}, 'POST');
  const provider = window as Window & { Razorpay?: Checkout };
  if (!provider.Razorpay)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => reject(Error('Checkout unavailable. Try again later.'));
      document.head.append(script);
    });
  if (!provider.Razorpay) throw Error('Checkout unavailable.');
  new provider.Razorpay({
    key: order.keyId,
    order_id: order.orderId,
    amount: order.amountPaise,
    currency: order.currency,
    name: 'GoVia',
    description: 'Ride · Test mode',
    handler: verify,
  }).open();
}
