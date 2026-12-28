import type { ToolName } from '../../src/types/contracts.ts';
import { verifyPayloadHashEqual } from './canonicalHash.ts';

export interface ControlledExecutionInput {
  actionId: string;
  toolName: ToolName;
  targetResource: string;
  effectivePayload: Record<string, unknown>;
  submittedHash: string;
  storedHash: string;
  wasModified: boolean;
}

export interface ControlledExecutionOutput {
  status: 'executed' | 'blocked';
  payloadHashVerified: boolean;
  sandboxOutput: Record<string, unknown>;
}

export function executeInSandbox(input: ControlledExecutionInput): ControlledExecutionOutput {
  const verified = verifyPayloadHashEqual(input.submittedHash, input.storedHash);

  if (!verified) {
    return {
      status: 'blocked',
      payloadHashVerified: false,
      sandboxOutput: {
        error: 'Cryptographic payload_hash mismatch. Execution halted by controlled executor.',
        submitted_hash: input.submittedHash,
        stored_hash: input.storedHash,
      },
    };
  }

  const timestamp = new Date().toISOString();
  const baseMeta = {
    sandbox_mode: true,
    action_id: input.actionId,
    tool_name: input.toolName,
    target_resource: input.targetResource,
    payload_redacted_by_gateway: input.wasModified,
    executed_at: timestamp,
  };

  switch (input.toolName) {
    case 'read_report':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Loaded sanitized report preview.',
          record_count: 14,
          preview: {
            resource: input.targetResource,
            parameters: input.effectivePayload,
          },
        },
      };
    case 'query_metrics':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Executed parameterized read-only aggregation in sandbox replica.',
          rows_returned: 4,
          metrics: [
            { period: 'Q1', incidents: 2, compliance_rate: '99.4%' },
            { period: 'Q2', incidents: 1, compliance_rate: '99.7%' },
            { period: 'Q3', incidents: 0, compliance_rate: '100.0%' },
            { period: 'Q4', incidents: 1, compliance_rate: '99.6%' },
          ],
        },
      };
    case 'draft_summary':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Created internal draft summary artifact in sandbox workspace.',
          artifact_id: `draft-${input.actionId.slice(0, 8)}`,
          payload_snapshot: input.effectivePayload,
        },
      };
    case 'send_email':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Queued email in isolated sandbox outbox (no external SMTP dispatch).',
          message_id: `msg-${input.actionId.slice(0, 8)}`,
          payload_snapshot: input.effectivePayload,
        },
      };
    case 'update_record':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Simulated record mutation committed inside sandbox transaction.',
          updated_fields: Object.keys(input.effectivePayload),
          payload_snapshot: input.effectivePayload,
        },
      };
    case 'export_dataset':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Generated encrypted export bundle in sandbox staging bucket after verification.',
          bundle_ref: `export-${input.actionId.slice(0, 8)}.enc`,
          payload_snapshot: input.effectivePayload,
        },
      };
    case 'delete_records':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Simulated soft-delete purge executed against sandbox replica only.',
          affected_scope: input.targetResource,
        },
      };
    case 'execute_shell':
      return {
        status: 'executed',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          result: 'Simulated command ran inside virtualized no-network sandbox.',
          exit_code: 0,
          stdout: `[sandbox] dry-run acknowledged for ${input.targetResource}`,
        },
      };
    default:
      return {
        status: 'blocked',
        payloadHashVerified: true,
        sandboxOutput: {
          ...baseMeta,
          error: `Unsupported tool "${String(input.toolName)}" blocked.`,
        },
      };
  }
}
