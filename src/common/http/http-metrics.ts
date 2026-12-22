import { Injectable } from '@nestjs/common';
import { Counter, Histogram, Registry } from '@prometheus-io/client';

@Injectable()
export class HttpMetrics {
  readonly registry = new Registry();
  private readonly requests = new Counter({
    name: 'ride_api_http_requests_total',
    help: 'Completed API requests by method, route and HTTP status.',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [this.registry],
  });
  private readonly duration = new Histogram({
    name: 'ride_api_http_request_duration_seconds',
    help: 'Time to complete an API request in seconds.',
    labelNames: ['method', 'route'] as const,
    registers: [this.registry],
  });

  observe(method: string, route: string, status: number, elapsedMs: number): void {
    this.requests.inc({ method, route, status: String(status) });
    this.duration.observe({ method, route }, elapsedMs / 1000);
  }
}
