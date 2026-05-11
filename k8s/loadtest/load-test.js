import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    medium_load: {
      executor: 'constant-arrival-rate',
      rate: 500,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 80,
      maxVUs: 300
    }
  }
};

function randomDob() {
  const year = Math.floor(Math.random() * (2010 - 1950 + 1)) + 1950;
  const month = String(Math.floor(Math.random() * 12) + 1).padStart(2, '0');
  const day = String(Math.floor(Math.random() * 28) + 1).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function () {
  const res = http.post('http://service-a.apps.svc.cluster.local/dob', JSON.stringify({ dob: randomDob() }), {
    headers: { 'Content-Type': 'application/json' }
  });
  check(res, { 'status is 200': (r) => r.status === 200 });
}
