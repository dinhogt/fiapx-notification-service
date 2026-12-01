import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { NotifyVideoFailedUseCase } from './application/notify-video-failed.use-case';
import { UpsertUserContactUseCase } from './application/upsert-user-contact.use-case';
import type { EmailSender } from './domain/ports/email-sender';
import type { NotificationRepository } from './domain/ports/notification-repository';
import type { UserContactRepository } from './domain/ports/user-contact-repository';
import type { NotificationEnv } from './infrastructure/config/env';
import {
  APP_ENV_CONFIG,
  EMAIL_SENDER,
  NOTIFICATION_REPOSITORY,
  USER_CONTACT_REPOSITORY,
} from './infrastructure/config/tokens';
import { createEmailSender } from './infrastructure/email/create-email-sender';
import { HealthService } from './infrastructure/health/health.service';
import { NotificationsConsumerService } from './infrastructure/messaging/notifications-consumer.service';
import { UserContactsConsumerService } from './infrastructure/messaging/user-contacts-consumer.service';
import { pinoRedactPaths } from './infrastructure/observability/redact';
import { PrismaNotificationRepository } from './infrastructure/prisma/prisma-notification.repository';
import { PrismaUserContactRepository } from './infrastructure/prisma/prisma-user-contact.repository';
import { PrismaService } from './infrastructure/prisma/prisma.service';
import {
  CORRELATION_HEADER,
  CorrelationMiddleware,
} from './interfaces/http/correlation.middleware';
import { HealthController } from './interfaces/http/health.controller';
import { MetricsController } from './interfaces/http/metrics.controller';

@Module({})
export class AppModule implements NestModule {
  static forRoot(env: NotificationEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            redact: {
              paths: pinoRedactPaths,
              censor: '[Redacted]',
            },
            customProps: (req: IncomingMessage) => ({
              correlationId: req.headers[CORRELATION_HEADER],
              service: env.OTEL_SERVICE_NAME,
              env: env.APP_ENV,
            }),
          },
        }),
      ],
      controllers: [HealthController, MetricsController],
      providers: [
        { provide: APP_ENV_CONFIG, useValue: env },
        HealthService,
        PrismaService,
        PrismaUserContactRepository,
        PrismaNotificationRepository,
        {
          provide: USER_CONTACT_REPOSITORY,
          useExisting: PrismaUserContactRepository,
        },
        {
          provide: NOTIFICATION_REPOSITORY,
          useExisting: PrismaNotificationRepository,
        },
        {
          provide: EMAIL_SENDER,
          useFactory: (): EmailSender => createEmailSender(env),
        },
        {
          provide: UpsertUserContactUseCase,
          useFactory: (contacts: UserContactRepository) => new UpsertUserContactUseCase(contacts),
          inject: [USER_CONTACT_REPOSITORY],
        },
        {
          provide: NotifyVideoFailedUseCase,
          useFactory: (
            contacts: UserContactRepository,
            notifications: NotificationRepository,
            emailSender: EmailSender,
          ) => new NotifyVideoFailedUseCase(contacts, notifications, emailSender),
          inject: [USER_CONTACT_REPOSITORY, NOTIFICATION_REPOSITORY, EMAIL_SENDER],
        },
        UserContactsConsumerService,
        NotificationsConsumerService,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
