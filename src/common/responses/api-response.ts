export interface ApiResponse {
  status: boolean;
  statuscode: number;
  message: string;
  data: object;
}

function objectData(payload: unknown): object {
  if (payload === null || payload === undefined) return {};
  if (Array.isArray(payload)) return { items: payload };
  if (typeof payload === 'object' && !(payload instanceof Date)) return payload;
  return { value: payload };
}

export function apiResponse(statuscode: number, message: string, payload?: unknown): ApiResponse {
  return { status: statuscode < 400, statuscode, message, data: objectData(payload) };
}
