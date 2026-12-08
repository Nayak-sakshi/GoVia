export function rideTopic() {
  const brokers = (process.env.KAFKA_BROKERS ?? '127.0.0.1:9092').split(',').map(host => host.trim());
  const topic = process.env.KAFKA_RIDE_TOPIC ?? 'ride-events.v1';
  if (brokers.some(host => !host) || !/^[a-zA-Z0-9._-]{1,249}$/.test(topic) || ['.', '..'].includes(topic)) {
    throw new Error('Invalid Kafka broker list or topic');
  }
  return { brokers, topic };
}
