export interface PaginateItemsOptions {
  cursor?: string
  pageSize?: number
  maxPageSize?: number
}

export interface PaginatedResult<T> {
  items: T[]
  totalCount: number
  pageSize: number
  hasMore: boolean
  nextCursor?: string
}

export interface RevisionValidationResult {
  valid: boolean
  reason?: string
  currentRevision: string | number
}

function resolveMaxPageSize(maxPageSize: number | undefined): number {
  if (maxPageSize === undefined) return 50
  if (!Number.isFinite(maxPageSize)) {
    throw new Error('Invalid maxPageSize.')
  }
  return Math.max(1, Math.floor(maxPageSize))
}

/** Slices a collection into a bounded page with an opaque offset cursor. */
export function paginateItems<T>(
  items: readonly T[],
  options: PaginateItemsOptions = {}
): PaginatedResult<T> {
  const maxPageSize = resolveMaxPageSize(options.maxPageSize)
  if (options.pageSize !== undefined && !Number.isFinite(options.pageSize)) {
    throw new Error('Invalid pageSize.')
  }
  const requestedPageSize = options.pageSize ?? 20
  const pageSize = Math.max(1, Math.min(Math.floor(requestedPageSize), maxPageSize))

  let offset = 0
  if (options.cursor !== undefined && options.cursor !== '') {
    if (!/^\d+$/.test(options.cursor)) {
      throw new Error('Invalid pagination cursor.')
    }
    offset = Number(options.cursor)
    if (!Number.isSafeInteger(offset)) {
      throw new Error('Invalid pagination cursor.')
    }
  }

  const pageItems = items.slice(offset, offset + pageSize)
  const hasMore = offset + pageItems.length < items.length

  return {
    items: pageItems,
    totalCount: items.length,
    pageSize,
    hasMore,
    ...(hasMore ? { nextCursor: String(offset + pageItems.length) } : {})
  }
}

/** Returns standard `cursor` and `pageSize` JSON Schema properties for paginated tools. */
export function createPaginationSchemaProperties(options: { maxPageSize?: number } = {}) {
  const maxPageSize = resolveMaxPageSize(options.maxPageSize)
  return {
    cursor: {
      type: 'string' as const,
      description: 'Opaque cursor from a previous page response.',
      maxLength: 64
    },
    pageSize: {
      type: 'integer' as const,
      description: `Maximum items to return (1-${maxPageSize}).`,
      minimum: 1,
      maximum: maxPageSize
    }
  }
}

/** Checks an optimistic concurrency revision token against the current state revision. */
export function validateRevision(
  currentRevision: string | number,
  providedRevision: string | number | undefined
): RevisionValidationResult {
  if (providedRevision === undefined || providedRevision === '') {
    return {
      valid: false,
      reason: `Missing revision token (current revision is ${String(currentRevision)}). Read the latest state before retrying.`,
      currentRevision
    }
  }
  if (providedRevision !== currentRevision) {
    return {
      valid: false,
      reason: `Stale revision "${String(providedRevision)}" (current revision is "${String(currentRevision)}"). Read the latest state before retrying.`,
      currentRevision
    }
  }
  return { valid: true, currentRevision }
}
