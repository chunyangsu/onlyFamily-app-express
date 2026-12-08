const redisKeys = require('@/data/constants/redisKeys')
const { deleteCache, deleteCacheByPattern } = require('@/utils/redisCache')
const env = require('@/config/env')

const RETRY_DELAY_MS = 30000
let retryTimer = null
let recoveryNeeded = false
let recovering = false
let recoveryClient = null
let stopped = false

const invalidateFamilyCache = async (familyId) => {
  if (!Number.isInteger(familyId) || familyId < 1 || familyId > 2147483647) throw new Error('清理家庭缓存必须提供有效家庭ID')
  const options = { throwOnError: true }
  // 限定精确家庭边界，family_1 不会误删 family_10；不清除其他家庭或登录凭证。
  await Promise.all([
    deleteCache(redisKeys.family.detail(familyId), options),
    deleteCache(redisKeys.kitchen.recipeCategory.list(familyId), options),
    deleteCache(redisKeys.kitchen.recipe.groupList(familyId), options),
    deleteCacheByPattern(redisKeys.kitchen.recipe.listPattern(familyId), options)
  ])
}

const scheduleRecovery = () => {
  if (stopped || retryTimer || !env.redis?.enabled) return
  retryTimer = setTimeout(() => {
    retryTimer = null
    void recoverDeletedFamilyCaches()
  }, RETRY_DELAY_MS)
  retryTimer.unref()
}

// family_list 的 deleted 记录是持久补偿依据，不依赖 Redis 本身保存重试任务。
// 重启/重连时按主键分页扫描；失败时再次扫描，成功删除空键同样算成功。
const recoverDeletedFamilyCaches = async () => {
  if (stopped || recovering || !recoveryNeeded) return
  recovering = true
  recoveryNeeded = false
  try {
    const { familyList } = require('@/models')
    const { Op } = require('sequelize')
    let lastId = 0
    while (!stopped) {
      const families = await familyList.findAll({
        where: { status: 'deleted', id: { [Op.gt]: lastId } },
        attributes: ['id'],
        order: [['id', 'ASC']],
        limit: 100,
        raw: true
      })
      if (!families.length) break
      for (const family of families) {
        if (stopped) return
        await invalidateFamilyCache(Number(family.id))
      }
      lastId = Number(families[families.length - 1].id)
    }
  } catch (error) {
    recoveryNeeded = true
    console.error('已删除家庭缓存补偿失败，将重试:', error)
  } finally {
    recovering = false
    if (recoveryNeeded) scheduleRecovery()
  }
}

const clearDeletedFamilyCache = async (familyId) => {
  if (!env.redis?.enabled) return
  try {
    await invalidateFamilyCache(familyId)
  } catch (error) {
    console.error(`家庭 ${familyId} 已删除，缓存清理失败，将补偿重试:`, error)
    recoveryNeeded = true
    scheduleRecovery()
  }
}

const onRedisReady = () => {
  recoveryNeeded = true
  void recoverDeletedFamilyCaches()
}

// 仅在数据库认证完成后启动；ready 同时覆盖后续 Redis 重连。
const startFamilyCacheCleanup = () => {
  if (!env.redis?.enabled || recoveryClient) return
  stopped = false
  recoveryClient = require('@/config/redis').redisClient
  recoveryClient.on('ready', onRedisReady)
  if (recoveryClient.isReady) onRedisReady()
}

const stopFamilyCacheCleanup = () => {
  stopped = true
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
  recoveryClient?.off('ready', onRedisReady)
  recoveryClient = null
}

module.exports = { clearDeletedFamilyCache, startFamilyCacheCleanup, stopFamilyCacheCleanup }
