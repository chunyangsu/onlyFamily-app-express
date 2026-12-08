const redisKeys = require('@/data/constants/redisKeys')
const { deleteCache, deleteCacheByPattern } = require('@/utils/redisCache')

// 菜品增删改影响分页位置、总数和分组结果，统一按家庭失效。
const invalidateRecipeCache = async (familyId) => {
  if (!Number.isInteger(familyId) || familyId < 1 || familyId > 2147483647) {
    throw new Error('清理菜品缓存必须提供有效家庭ID')
  }
  await Promise.all([deleteCacheByPattern(redisKeys.kitchen.recipe.listPattern(familyId)), deleteCache(redisKeys.kitchen.recipe.groupList(familyId))])
}

module.exports = { invalidateRecipeCache }
