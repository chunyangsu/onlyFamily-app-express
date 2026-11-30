const { Op } = require('sequelize')
const { dishCategoryList, dishList, attachmentList } = require('@/models')
const { getAttachmentList } = require('@/services/common/attachment')
const codeEnum = require('@/data/enum/code')

const invalidParam = (message) => {
  const error = new Error(message)
  error.status = 400
  error.code = codeEnum.paramInvalid
  return error
}

const validateId = (value, label) => {
  if (!['string', 'number'].includes(typeof value) || !/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) {
    throw invalidParam(`${label}必须为有效正整数`)
  }
  return Number(value)
}

const validateName = (value, required = false) => {
  if (!required && value === undefined) return ''
  if (typeof value !== 'string' || value.trim().length > 50 || (required && !value.trim())) {
    throw invalidParam('菜品名称必须为不超过50个字符的字符串且新增时不能为空')
  }
  return value.trim()
}

const parseCategoryIds = (value) => {
  if (value === undefined || value === '') return []
  const ids = typeof value === 'string' ? value.split(',').map((id) => id.trim()) : value
  if (!Array.isArray(ids)) throw invalidParam('分类ID必须为逗号分隔的正整数')
  return [...new Set(ids.map((id) => validateId(id, '分类ID')))]
}

// 即使历史数据错误地引用了外家庭附件，也不能为其生成签名 URL。
const withMainImageUrls = async (dishes, familyId) => {
  const mainImageIds = [
    ...new Set(
      dishes
        .map((dish) => dish.mainImageId)
        .filter((id) => Number(id) > 0)
        .map(String)
    )
  ]
  const attachments = mainImageIds.length ? await getAttachmentList(mainImageIds, { familyId }) : []
  const attachmentMap = new Map(attachments.map((attachment) => [String(attachment.id), attachment]))
  return dishes.map((dish) => {
    const attachment = attachmentMap.get(String(dish.mainImageId))
    return { ...dish, mainImageUrl: attachment?.url ?? '', expiresTime: attachment?.url ? (attachment.expiresTime ?? null) : null }
  })
}

const dishService = {
  /**
   * 获取菜品列表
   * @param {Object} query familyId、name、page（默认1）、pageSize（默认4）
   */
  getDishList: async (query = {}) => {
    const { familyId, name, page = 1, pageSize = 4 } = query
    const currentFamilyId = validateId(familyId, '家庭ID')
    const currentPage = validateId(page, '页码')
    const limit = validateId(pageSize, '每页条数')
    if (limit > 100) throw invalidParam('每页条数不能超过100')
    const keyword = validateName(name)
    const where = { familyId: currentFamilyId, status: 'normal' }
    if (keyword) {
      where.name = {
        [Op.like]: `%${keyword}%`
      }
    }

    const { count, rows: dishes } = await dishList.findAndCountAll({
      where,
      order: [
        ['createTime', 'DESC'],
        ['id', 'DESC']
      ],
      limit: limit,
      offset: (currentPage - 1) * limit,
      raw: true
    })

    return {
      total: count,
      list: await withMainImageUrls(dishes, currentFamilyId)
    }
  },
  /**
   * 获取菜品列表(按菜品分类分组)
   */
  getDishGroupList: async (query = {}) => {
    const { name, categoryIds, familyId } = query
    const currentFamilyId = validateId(familyId, '家庭ID')
    const keyword = validateName(name)
    const categoryIdArr = parseCategoryIds(categoryIds)

    // 2. 构建分类查询条件
    const categoryWhere = {
      familyId: currentFamilyId,
      status: 'normal'
    }
    if (categoryIdArr.length) {
      categoryWhere.id = {
        [Op.in]: categoryIdArr
      }
    }

    // 3. 构建菜品查询条件
    const dishWhere = {
      familyId: currentFamilyId,
      status: 'normal'
    }
    if (keyword) {
      dishWhere.name = {
        [Op.like]: `%${keyword}%`
      }
    }
    if (categoryIdArr.length) {
      dishWhere.categoryId = {
        [Op.in]: categoryIdArr
      }
    }
    // 4. 查询分类和菜品
    const [categoryList, dishes] = await Promise.all([
      dishCategoryList.findAll({
        where: categoryWhere,
        order: [['id', 'ASC']],
        raw: true
      }),

      dishList.findAll({
        where: dishWhere,
        order: [['id', 'DESC']],
        raw: true
      })
    ])

    // 只为实际返回分类中的菜品生成主图 URL。
    const validCategoryIds = new Set(categoryList.map((category) => category.id))
    const dishesWithMainImageUrl = await withMainImageUrls(
      dishes.filter((dish) => validCategoryIds.has(dish.categoryId)),
      currentFamilyId
    )

    // 5. 根据分类ID分组菜品
    const categories = categoryList.map((category) => {
      const categoryDishes = dishesWithMainImageUrl.filter((dish) => dish.categoryId === category.id)

      return {
        categoryId: category.id,
        categoryName: category.name,
        dishList: categoryDishes
      }
    })

    // 保持原有返回结构，包含当前家庭的空分类。
    const resultCategories = categories

    // 7. 返回结果
    const list = {
      total: resultCategories.reduce((total, category) => total + category.dishList.length, 0),
      list: resultCategories
    }
    return list
  },
  /**
   * 创建菜品
   * @param {Object} data 对象参数
   */
  createDish: async (data = {}) => {
    const { userId, familyId, name, mainImageId, categoryId, introduction, makeProcess, price } = data
    const params = {
      familyId: validateId(familyId, '家庭ID'),
      name: validateName(name, true),
      mainImageId: validateId(mainImageId, '主图ID'),
      categoryId: validateId(categoryId, '分类ID'),
      introduction,
      makeProcess,
      price,
      createId: validateId(userId, '用户ID')
    }

    // 不按创建人隔离：同一家庭成员共享菜品；关联资源必须属于同一家庭
    const category = await dishCategoryList.findOne({
      where: { id: params.categoryId, familyId: params.familyId, status: 'normal' },
      attributes: ['id'],
      raw: true
    })
    if (!category) throw invalidParam('菜品分类不存在或不属于当前家庭')

    const mainImage = await attachmentList.findOne({
      where: { id: params.mainImageId, familyId: params.familyId, status: 'normal' },
      attributes: ['id'],
      raw: true
    })
    if (!mainImage) throw invalidParam('菜品主图不存在或不属于当前家庭')

    const newData = await dishList.create(params)
    return newData
  }
}

module.exports = dishService
