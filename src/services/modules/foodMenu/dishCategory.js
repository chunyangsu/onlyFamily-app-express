const { Op, UniqueConstraintError } = require('sequelize')
const { dishCategoryList } = require('@/models')
const codeEnum = require('@/data/enum/code')
const redisKeys = require('@/data/constants/redisKeys')
const redisTTL = require('@/data/constants/redisTTL')
const { getCache, setCache, deleteCache } = require('@/utils/redisCache')

const validateId = (value, label) => {
  if (!['string', 'number'].includes(typeof value) || !/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) {
    const error = new Error(`${label}必须为有效正整数`)
    error.status = 400
    error.code = codeEnum.paramInvalid
    throw error
  }
  return Number(value)
}

const validateName = (value, required = true) => {
  if (!required && value === undefined) return ''
  if (typeof value !== 'string' || value.trim().length > 50 || (required && !value.trim())) {
    const error = new Error('分类名称必须为不超过50个字符的非空字符串')
    error.status = 400
    error.code = codeEnum.paramInvalid
    throw error
  }
  return value.trim()
}

const duplicateNameError = () => {
  const error = new Error('当前家庭已存在同名分类')
  error.status = 409
  return error
}

const dishCategoryService = {
  /**
   * 获取菜品分类列表
   * @param {Object} query familyId、name
   */
  getDishCategoryList: async (query = {}) => {
    const { familyId, name } = query

    const currentFamilyId = validateId(familyId, '家庭ID')
    const keyword = validateName(name, false)

    // redis缓存key
    const cacheKey = redisKeys.food.dishCategory.list(currentFamilyId)

    // 1. 没有搜索关键词时，优先读取Redis
    // 搜索结果不使用完整列表缓存，避免缓存内容相互覆盖
    if (!keyword) {
      const cachedList = await getCache(cacheKey)

      if (Array.isArray(cachedList)) {
        // 返回：缓存列表数据
        return cachedList
      }
    }

    // 2. Redis未命中或存在搜索关键词，查询 MySQL
    const where = { familyId: currentFamilyId, status: 'normal' }

    if (keyword) {
      where.name = { [Op.like]: `%${keyword}%` }
    }
    const list = await dishCategoryList.findAll({ where, order: [['id', 'ASC']], raw: true })
    // 3. 只有完整列表才写入 Redis
    if (!keyword) {
      await setCache(cacheKey, list, redisTTL.long)
    }
    // 返回：列表数据
    return list
  },
  /**
   * 创建菜品分类
   * @param {Object} data userId, familyId、name
   */
  createDishCategory: async (data = {}) => {
    const { userId, familyId, name } = data
    const params = {
      familyId: validateId(familyId, '家庭ID'),
      name: validateName(name),
      createId: validateId(userId, '用户ID')
    }
    // 提前给出友好提示，最终仍由数据库联合唯一索引兜底并发创建
    const existing = await dishCategoryList.findOne({
      where: { familyId: params.familyId, name: params.name },
      attributes: ['id']
    })
    if (existing) throw duplicateNameError()

    try {
      // 1. 先写入mySql
      const newData = await dishCategoryList.create(params)
      // 2. mySql写入成功后，删除当前家庭的分类缓存
      const cacheKey = redisKeys.food.dishCategory.list(params.familyId)
      await Promise.all([deleteCache(cacheKey), deleteCache(redisKeys.food.dish.groupList(params.familyId))])
      // 返回：新数据
      return newData
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw duplicateNameError()
      }
      throw error
    }
  }
}

module.exports = dishCategoryService
