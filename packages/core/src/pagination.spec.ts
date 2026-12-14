import { expect, it } from 'vitest'
import { createPaginationSchemaProperties, paginateItems, validateRevision } from './pagination'
import { validateJsonSchema, validateJsonValue } from './schema'

it('paginates collections with bounded page sizes and cursors', () => {
  const items = Array.from({ length: 5 }, (_, index) => ({ id: index + 1 }))
  const page1 = paginateItems(items, { pageSize: 2 })
  expect(page1).toEqual({
    items: [{ id: 1 }, { id: 2 }],
    totalCount: 5,
    pageSize: 2,
    hasMore: true,
    nextCursor: '2'
  })

  const page2 = paginateItems(items, { cursor: page1.nextCursor, pageSize: 2 })
  expect(page2).toEqual({
    items: [{ id: 3 }, { id: 4 }],
    totalCount: 5,
    pageSize: 2,
    hasMore: true,
    nextCursor: '4'
  })

  const page3 = paginateItems(items, { cursor: page2.nextCursor, pageSize: 100, maxPageSize: 3 })
  expect(page3).toEqual({
    items: [{ id: 5 }],
    totalCount: 5,
    pageSize: 3,
    hasMore: false
  })

  expect(() => paginateItems(items, { cursor: 'bad-cursor' })).toThrow('Invalid pagination cursor.')
  expect(() => paginateItems(items, { cursor: '9007199254740992' })).toThrow(
    'Invalid pagination cursor.'
  )
  expect(() => paginateItems(items, { pageSize: Number.NaN })).toThrow('Invalid pageSize.')
  expect(() => paginateItems(items, { pageSize: Number.POSITIVE_INFINITY })).toThrow(
    'Invalid pageSize.'
  )
  expect(() => paginateItems(items, { maxPageSize: Number.NaN })).toThrow('Invalid maxPageSize.')
  expect(() => createPaginationSchemaProperties({ maxPageSize: Number.POSITIVE_INFINITY })).toThrow(
    'Invalid maxPageSize.'
  )
})

it('creates valid pagination schema properties', () => {
  const props = createPaginationSchemaProperties({ maxPageSize: 25 })
  const schema = { type: 'object', properties: props, additionalProperties: false }
  expect(validateJsonSchema(schema)).toEqual([])
  expect(validateJsonValue({ cursor: '25', pageSize: 25 }, schema)).toEqual([])
  expect(validateJsonValue({ pageSize: 26 }, schema)).not.toEqual([])
})

it('validates optimistic concurrency revisions', () => {
  expect(validateRevision('rev_2', 'rev_2')).toEqual({ valid: true, currentRevision: 'rev_2' })
  expect(validateRevision(3, undefined)).toMatchObject({ valid: false, currentRevision: 3 })
  expect(validateRevision('rev_2', 'rev_1')).toMatchObject({
    valid: false,
    currentRevision: 'rev_2'
  })
})
