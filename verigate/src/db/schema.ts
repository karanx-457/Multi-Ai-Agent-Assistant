import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  taskCode: text('task_code').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  prompt: text('prompt').notNull(),
  agentRole: text('agent_role').notNull(), // researcher | analyst | operator | admin
  requestedToolHint: text('requested_tool_hint'),
  status: text('status').notNull(), // running | awaiting_approval | completed | rejected | error
  researchOutput: text('research_output'),
  analysisOutput: text('analysis_output'),
  planningOutput: text('planning_output'),
  verificationOutput: text('verification_output'),
  finalSummary: text('final_summary'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const actionRequests = pgTable('action_requests', {
  id: serial('id').primaryKey(),
  actionId: text('action_id').notNull().unique(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  source: text('source').notNull(), // pipeline | gateway_test
  toolName: text('tool_name').notNull(),
  targetResource: text('target_resource').notNull(),
  justification: text('justification').notNull(),
  agentRole: text('agent_role').notNull(),
  payloadJson: text('payload_json').notNull(),
  payloadHash: text('payload_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securityDecisions = pgTable('security_decisions', {
  id: serial('id').primaryKey(),
  actionId: text('action_id')
    .references(() => actionRequests.actionId, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  decision: text('decision').notNull(), // APPROVE | REJECT | MODIFY | ESCALATE
  riskScore: integer('risk_score').notNull(),
  rbacAllowed: boolean('rbac_allowed').notNull(),
  rbacReason: text('rbac_reason').notNull(),
  threatScore: integer('threat_score').notNull(),
  threatFlagsJson: text('threat_flags_json').notNull(),
  piiFoundJson: text('pii_found_json').notNull(),
  decisionReasonsJson: text('decision_reasons_json').notNull(),
  modifiedPayloadJson: text('modified_payload_json'),
  evaluatedPayloadHash: text('evaluated_payload_hash').notNull(),
  gatewayError: boolean('gateway_error').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const approvalRequests = pgTable('approval_requests', {
  id: serial('id').primaryKey(),
  actionId: text('action_id')
    .references(() => actionRequests.actionId, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  payloadHash: text('payload_hash').notNull(),
  status: text('status').notNull(), // pending | approved | rejected
  reviewerEmail: text('reviewer_email'),
  reviewNote: text('review_note'),
  decidedAt: timestamp('decided_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const executionResults = pgTable('execution_results', {
  id: serial('id').primaryKey(),
  actionId: text('action_id')
    .references(() => actionRequests.actionId, { onDelete: 'cascade' })
    .notNull(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  status: text('status').notNull(), // executed | blocked | failed
  payloadHashVerified: boolean('payload_hash_verified').notNull(),
  submittedHash: text('submitted_hash').notNull(),
  storedHash: text('stored_hash').notNull(),
  sandboxOutputJson: text('sandbox_output_json').notNull(),
  executedAt: timestamp('executed_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  actionId: text('action_id'),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(),
  actor: text('actor').notNull(),
  severity: text('severity').notNull(), // info | warning | critical
  summary: text('summary').notNull(),
  payloadHash: text('payload_hash'),
  metadataJson: text('metadata_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  tasks: many(tasks),
  actionRequests: many(actionRequests),
  approvalRequests: many(approvalRequests),
  auditLogs: many(auditLogs),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  owner: one(users, {
    fields: [tasks.userId],
    references: [users.id],
  }),
  actionRequests: many(actionRequests),
  auditLogs: many(auditLogs),
}));
