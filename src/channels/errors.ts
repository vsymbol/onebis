type ServiceCode =
  | 'unknown_channel'
  | 'not_found'
  | 'invalid_patch'
  | 'invalid_transition'
  | 'artifact_rejected'
  | 'check_failed'
  | 'export_blocked'
  | 'conflict'
  | 'create_conflict'
  | 'write_denied'
  | 'protocol_unsupported'

export type ServiceError = {
  code: ServiceCode
  message: string
  field?: string
  nextAction?: string
  revision?: string
}

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; error: ServiceError }

export function serviceError(error: ServiceError): ServiceResult<never> {
  return { ok: false, error }
}

export class ChannelFailure extends Error {
  constructor(readonly failure: ServiceError) {
    super(failure.message)
  }
}

export function raise(error: ServiceError): never {
  throw new ChannelFailure(error)
}
