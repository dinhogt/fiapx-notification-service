import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { NotifyVideoFailedUseCase } from '../../application/notify-video-failed.use-case';
import { ContactNotFoundError } from '../../domain/contact-not-found.error';
import type { NotificationEnv } from '../config/env';
import { APP_ENV_CONFIG } from '../config/tokens';

const POLL_INTERVAL_MS = 1_000;
const MAX_MESSAGES = 10;
const WAIT_TIME_SECONDS = 1;
const VISIBILITY_TIMEOUT_SECONDS = 30;

@Injectable()
export class NotificationsConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsConsumerService.name);
  private readonly client: SQSClient;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;

  constructor(
    private readonly notifyVideoFailed: NotifyVideoFailedUseCase,
    @Inject(APP_ENV_CONFIG) private readonly env: NotificationEnv,
  ) {
    this.client = new SQSClient({
      region: env.AWS_REGION,
      endpoint: env.AWS_ENDPOINT,
      credentials:
        env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  onModuleInit(): void {
    if (this.env.APP_ENV === 'test' || this.env.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => {
      void this.drain();
    }, POLL_INTERVAL_MS);
    this.timer.unref?.();
    void this.drain();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async drain(): Promise<void> {
    if (this.stopped || this.running) {
      return;
    }
    this.running = true;
    try {
      const received = await this.client.send(
        new ReceiveMessageCommand({
          QueueUrl: this.env.NOTIFICATIONS_QUEUE_URL,
          MaxNumberOfMessages: MAX_MESSAGES,
          WaitTimeSeconds: WAIT_TIME_SECONDS,
          VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
        }),
      );
      for (const message of received.Messages ?? []) {
        await this.handleMessage(message.Body, message.ReceiptHandle);
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Notifications consumer poll failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      this.running = false;
    }
  }

  /** Used by integration/unit tests to process a body without SQS. */
  async processBody(body: unknown): Promise<string> {
    return this.notifyVideoFailed.execute(body);
  }

  private async handleMessage(
    body: string | undefined,
    receiptHandle: string | undefined,
  ): Promise<void> {
    if (!body || !receiptHandle) {
      return;
    }
    let parsed: unknown = body;
    try {
      parsed = JSON.parse(body) as unknown;
    } catch {
      this.logger.warn('Notifications message is not JSON; deleting');
      await this.delete(receiptHandle);
      return;
    }

    if (typeof parsed === 'object' && parsed !== null && 'Message' in parsed) {
      const snsMessage = (parsed as { Message?: unknown }).Message;
      if (typeof snsMessage === 'string') {
        try {
          parsed = JSON.parse(snsMessage) as unknown;
        } catch {
          this.logger.warn('SNS Message field is not JSON; deleting');
          await this.delete(receiptHandle);
          return;
        }
      }
    }

    try {
      const result = await this.notifyVideoFailed.execute(parsed);
      if (result === 'invalid_message') {
        this.logger.warn(`Invalid video.failed message deleted (${result})`);
      }
      await this.delete(receiptHandle);
    } catch (error: unknown) {
      if (error instanceof ContactNotFoundError) {
        this.logger.warn(`${error.message}; will retry via VT`);
        return;
      }
      this.logger.warn(
        `Notifications handling failed (will retry): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async delete(receiptHandle: string): Promise<void> {
    await this.client.send(
      new DeleteMessageCommand({
        QueueUrl: this.env.NOTIFICATIONS_QUEUE_URL,
        ReceiptHandle: receiptHandle,
      }),
    );
  }
}
