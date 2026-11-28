const { Op, UniqueConstraintError } = require('sequelize')
const { dishCategoryList } = require('@/models')
const codeEnum = require('@/data/enum/code')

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
    const where = { familyId: validateId(familyId, '家庭ID'), status: 'normal' }
    const keyword = validateName(name, false)
    if (keyword) {
      where.name = { [Op.like]: `%${keyword}%` }
    }
    const list = await dishCategoryList.findAll({ where, order: [['id', 'ASC']] })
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
    // 提前给出友好提示，最终仍由数据库联合唯一索引兜底并发创建。
    const existing = await dishCategoryList.findOne({
      where: { familyId: params.familyId, name: params.name },
      attributes: ['id']
    })
    if (existing) throw duplicateNameError()

    try {
      return await dishCategoryList.create(params)
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw duplicateNameError()
      }
      throw error
    }
  }
}

module.exports = dishCategoryService
