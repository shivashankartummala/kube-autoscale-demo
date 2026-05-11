import express from 'express';
import { Counter, Histogram, register } from 'prom-client';
import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

const queueUrl = process.env.SQS_QUEUE_URL;
const region = process.env.AWS_REGION || 'us-east-1';
const sqs = new SQSClient({ region });

const processed = new Counter({ name: 'service_b_messages_processed_total', help: 'Messages processed total' });
const failures = new Counter({ name: 'service_b_messages_failed_total', help: 'Messages failed total' });
const latency = new Histogram({ name: 'service_b_processing_latency_seconds', help: 'Message processing latency' });

async function poll() {
  while (true) {
    try {
      const out = await sqs.send(new ReceiveMessageCommand({ QueueUrl: queueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 20 }));
      for (const m of out.Messages || []) {
        const end = latency.startTimer();
        try {
          const payload = JSON.parse(m.Body);
          console.log(`Tada! You are ${payload.age} years old.`);
          await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: m.ReceiptHandle }));
          processed.inc();
        } catch (err) {
          failures.inc();
          console.error(err);
        } finally {
          end();
        }
      }
    } catch (err) {
      failures.inc();
      console.error(err);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const app = express();
app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.listen(8081, () => console.log('metrics server on 8081'));
poll();
