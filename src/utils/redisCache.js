const { redisClient } = require('@/config/redis')

const CACHE_COMMAND_TIMEOUT_MS = 500

// 同时限制排队和等待响应的时间；仅依赖取消信号不能保证已发送命令及时返回。
const runCacheCommand = async (command) => {
  const controller = new AbortController()
  let timer
  try {
    const deadline = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Redis cache command timed out after ${CACHE_COMMAND_TIMEOUT_MS}ms`))
        controller.abort()
      }, CACHE_COMMAND_TIMEOUT_MS)
    })
    return await Promise.race([command(redisClient.withAbortSignal(controller.signal), controller.signal), deadline])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 获取缓存
 * @param {*} key 缓存key
 * @returns {Promise<*>}
 */
const getCache = async (key) => {
  if (!redisClient.isReady) return null
  try {
    const value = await runCacheCommand((client) => client.get(key))

    return value === null ? null : JSON.parse(value)
  } catch (error) {
    console.error('Redis Get cache error:', error)
    return null
  }
}

/**
 * 设置缓存
 * @param {*} key 缓存 Key
 * @param {*} value 缓存内容
 * @param {*} expire 过期时间，单位秒，默认300秒(5分钟)
 * @returns {Promise<boolean>}
 */
const setCache = async (key, value, expire = 300) => {
  if (!redisClient.isReady) return false
  try {
    await runCacheCommand((client) => client.set(key, JSON.stringify(value), { EX: expire }))

    return true
  } catch (error) {
    console.error('Redis Set cache error:', error)
    return false
  }
}

/**
 * 删除缓存
 * @param {string} key 缓存 Key
 * @param {Object} options throwOnError 为 true 时向调用方报告断线/失败，以便补偿。
 * @returns {Promise<number>}
 */
const deleteCache = async (key, { throwOnError = false } = {}) => {
  if (!redisClient.isReady) {
    if (throwOnError) throw new Error('Redis is not ready')
    return 0
  }
  try {
    return await runCacheCommand((client) => client.del(key))
  } catch (error) {
    if (throwOnError) throw error
    console.error('Redis Delete cache error:', error)
    return 0
  }
}

/**
 * 扫描并分批删除指定业务范围的缓存，调用方必须提供限定家庭/业务的模式。
 * 整次扫描共用500ms上限；失败时可能已删除部分键，由TTL兜底剩余缓存。
 * throwOnError 为 true 时报告失败；默认保持原有降级行为。
 */
const deleteCacheByPattern = async (pattern, { throwOnError = false } = {}) => {
  if (!redisClient.isReady) {
    if (throwOnError) throw new Error('Redis is not ready')
    return 0
  }
  try {
    return await runCacheCommand(async (client, signal) => {
      let cursor = '0'
      let deleted = 0
      do {
        signal.throwIfAborted()
        const result = await client.scan(cursor, { MATCH: pattern, COUNT: 100 })
        cursor = String(result.cursor)
        // COUNT只是扫描提示，并不保证返回的键数不超过100。
        for (let offset = 0; offset < result.keys.length; offset += 100) {
          signal.throwIfAborted()
          deleted += await client.unlink(result.keys.slice(offset, offset + 100))
        }
      } while (cursor !== '0')
      return deleted
    })
  } catch (error) {
    if (throwOnError) throw error
    console.error('Redis Delete cache by pattern error:', error)
    return 0
  }
}

module.exports = {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern
}
