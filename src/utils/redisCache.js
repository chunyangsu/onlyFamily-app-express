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
    return await Promise.race([command(redisClient.withAbortSignal(controller.signal)), deadline])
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
 * @returns {Promise<number>}
 */
const deleteCache = async (key) => {
  if (!redisClient.isReady) return 0
  try {
    return await runCacheCommand((client) => client.del(key))
  } catch (error) {
    console.error('Redis Delete cache error:', error)
    return 0
  }
}

module.exports = {
  getCache,
  setCache,
  deleteCache
}
