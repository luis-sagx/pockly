import { toolRegistry } from './tools';
import { ToolRegistry, validateDefinition, Workflow, WorkflowError } from './workflow';

export { DEFAULT_BATCH_LIMITS, runBatch, sanitizeFilename } from './batch';
export type { BatchInput, BatchLimits, BatchOptions, BatchProgress, BatchResult } from './batch';
export { toolRegistry } from './tools';
export {
  MAX_WORKFLOW_NAME,
  MAX_WORKFLOW_STEPS,
  ToolRegistry,
  WORKFLOW_KINDS,
  WorkflowError,
} from './workflow';
export type {
  Localized,
  ParameterDefinition,
  ParameterValue,
  ToolDefinition,
  Workflow,
  WorkflowErrorCode,
  WorkflowKind,
  WorkflowOutput,
  WorkflowStep,
} from './workflow';

export function validateWorkflow(value: unknown, registry: ToolRegistry = toolRegistry): Workflow {
  return validateDefinition(value, registry);
}

/** A future provider returns JSON for review. The port has no access to input files or execution. */
export interface WorkflowProposalSource {
  propose(instruction: string, signal?: AbortSignal): Promise<string>;
}

export function readWorkflowProposal(
  json: string,
  registry: ToolRegistry = toolRegistry,
): Workflow {
  if (json.length > 16 * 1024)
    throw new WorkflowError('size', 'The workflow proposal is too large.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new WorkflowError('workflow', 'The workflow proposal must be valid JSON.');
  }
  return validateWorkflow(parsed, registry);
}
