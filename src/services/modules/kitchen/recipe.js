const { Op, literal } = require('sequelize')
const { sequelize, userList, familyList, familyUserMap, recipeCategoryList, recipeList, attachmentList } = require('@/models')
const { getAttachmentList } = require('@/services/common/attachment')
const codeEnum = require('@/data/enum/code')
const redisKeys = require('@/data/constants/redisKeys')
const redisTTL = require('@/data/constants/redisTTL')
const { getCache, setCache } = require('@/utils/redisCache')
const { invalidateRecipeCache } = require('@/utils/recipeCache')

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

const isPositiveId = (value) => Number.isInteger(value) && value > 0 && value <= 2147483647
const isValidCachedCategory = (item, familyId) =>
  item !== null &&
  typeof item === 'object' &&
  !Array.isArray(item) &&
  isPositiveId(item.id) &&
  item.familyId === familyId &&
  item.status === 'normal' &&
  typeof item.name === 'string' &&
  item.name.trim().length > 0 &&
  item.name.length <= 50

const isValidCachedDish = (item, familyId) =>
  isValidCachedCategory(item, familyId) && isPositiveId(item.categoryId) && isPositiveId(item.mainImageId) && !Object.hasOwn(item, 'mainImageUrl') && !Object.hasOwn(item, 'expiresTime')

const isValidPageCache = (value, familyId, page, pageSize) =>
  value !== null &&
  typeof value === 'object' &&
  Number.isSafeInteger(value.total) &&
  value.total >= 0 &&
  Array.isArray(value.list) &&
  value.list.length === Math.max(0, Math.min(pageSize, value.total - (page - 1) * pageSize)) &&
  value.list.every((item) => isValidCachedDish(item, familyId))

const isValidGroupCache = (value, familyId) =>
  value !== null &&
  typeof value === 'object' &&
  Array.isArray(value.categoryList) &&
  Array.isArray(value.dishes) &&
  value.categoryList.every((item) => isValidCachedCategory(item, familyId)) &&
  value.dishes.every((item) => isValidCachedDish(item, familyId) && (item.isPublish === true || item.isPublish === 1))

// 即使历史数据错误地引用了外家庭附件，也不能为其生成签名 URL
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

const recipeService = {
  /**
   * 获取菜谱列表
   * @param {Object} query familyId、createId、 name、categoryIds、 page（默认1）、pageSize（默认20）
   */
  getRecipeList: async (query = {}) => {
    const { familyId, createId, name, categoryIds, page = 1, pageSize = 20 } = query
    const currentFamilyId = validateId(familyId, '家庭ID')
    const currentCreateId = Number(createId) > 0 ? validateId(createId, '创建人ID') : 0
    if (categoryIds !== undefined && typeof categoryIds !== 'string') throw invalidParam('分类ID必须为逗号分隔的正整数字符串')
    const categoryIdArr = parseCategoryIds(categoryIds?.trim())
    const currentPage = validateId(page, '页码')
    const limit = validateId(pageSize, '每页条数')
    if (limit > 100) throw invalidParam('每页条数不能超过100')
    const keyword = validateName(name)
    // 创建人或分类筛选不读写家庭公共分页缓存，避免总数和分页数据混用。
    const useCache = !keyword && currentCreateId === 0 && categoryIdArr.length === 0
    const cacheKey = redisKeys.kitchen.recipe.list(currentFamilyId, currentPage, limit)
    if (useCache) {
      const cached = await getCache(cacheKey)
      if (isValidPageCache(cached, currentFamilyId, currentPage, limit)) {
        return { total: cached.total, list: await withMainImageUrls(cached.list, currentFamilyId) }
      }
    }
    const where = { familyId: currentFamilyId, status: 'normal' }
    if (currentCreateId > 0) where.createId = currentCreateId
    if (categoryIdArr.length) where.categoryId = { [Op.in]: categoryIdArr }
    if (keyword) {
      where.name = {
        [Op.like]: `%${keyword}%`
      }
    }

    const order = []
    if (categoryIdArr.length) {
      // ID 已严格校验并转换为整数，去重后保持首次出现顺序；在 LIMIT/OFFSET 前排序。
      order.push([literal(`FIELD(\`categoryId\`, ${categoryIdArr.join(',')})`), 'ASC'])
    }
    order.push(['createTime', 'DESC'], ['id', 'DESC'])
    const { count, rows: dishes } = await recipeList.findAndCountAll({
      where,
      order,
      limit: limit,
      offset: (currentPage - 1) * limit,
      raw: true
    })

    // 只保存数据库原始数据，不缓存有过期时间的OSS签名链接
    if (useCache) await setCache(cacheKey, { total: count, list: dishes }, redisTTL.medium)
    return {
      total: count,
      list: await withMainImageUrls(dishes, currentFamilyId)
    }
  },
  /**
   * 获取菜单列表
   */
  getFoodMenuList: async (query = {}) => {
    const { name, categoryIds, familyId } = query
    const currentFamilyId = validateId(familyId, '家庭ID')
    const keyword = validateName(name)
    const categoryIdArr = parseCategoryIds(categoryIds)
    // 无名称搜索时共用家庭完整数据缓存，分类筛选在缓存读写之后执行。
    const useCache = !keyword
    const cacheKey = redisKeys.kitchen.recipe.groupList(currentFamilyId)
    const cached = useCache ? await getCache(cacheKey) : null
    let categoryList
    let dishes

    if (isValidGroupCache(cached, currentFamilyId)) {
      categoryList = cached.categoryList
      dishes = cached.dishes
    } else {
      // 2. 构建分类查询条件
      const categoryWhere = {
        familyId: currentFamilyId,
        status: 'normal'
      }
      if (!useCache && categoryIdArr.length) {
        categoryWhere.id = {
          [Op.in]: categoryIdArr
        }
      }

      // 3. 构建菜品查询条件
      const dishWhere = {
        familyId: currentFamilyId,
        status: 'normal',
        isPublish: true
      }
      if (keyword) {
        dishWhere.name = {
          [Op.like]: `%${keyword}%`
        }
      }
      if (!useCache && categoryIdArr.length) {
        dishWhere.categoryId = {
          [Op.in]: categoryIdArr
        }
      }
      // 4. 查询分类和菜品
      const results = await Promise.all([
        recipeCategoryList.findAll({
          where: categoryWhere,
          order: [['id', 'ASC']],
          raw: true
        }),

        recipeList.findAll({
          where: dishWhere,
          order: [['id', 'DESC']],
          raw: true
        })
      ])
      categoryList = results[0]
      dishes = results[1]

      if (useCache) await setCache(cacheKey, { categoryList, dishes }, redisTTL.medium)
    }

    // 不将筛选后的数据回写到家庭公共缓存，避免不同分类查询互相污染。
    if (categoryIdArr.length) {
      const selectedCategoryIds = new Set(categoryIdArr)
      categoryList = categoryList.filter((category) => selectedCategoryIds.has(category.id))
    }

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

    // 保持原有返回结构，包含当前家庭的空分类
    const resultCategories = categories

    // 7. 返回结果
    const list = {
      total: resultCategories.reduce((total, category) => total + category.dishList.length, 0),
      list: resultCategories
    }
    return list
  },
  /**
   * 新建菜谱
   * @param {Object} data 对象参数
   */
  createRecipe: async (data = {}) => {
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
    const category = await recipeCategoryList.findOne({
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

    const newData = await recipeList.create(params)
    await invalidateRecipeCache(params.familyId)
    return newData
  },
  /**
   * 编辑菜谱
   * @param {Object} data 对象参数
   */
  editRecipe: async (data = {}) => {
    const { userId, familyId, id, name, mainImageId, categoryId, introduction, makeProcess, price } = data
    const currentFamilyId = validateId(familyId, '家庭ID')
    const recipeId = validateId(id, '菜谱ID')
    const params = {
      name: validateName(name, true),
      mainImageId: validateId(mainImageId, '主图ID'),
      categoryId: validateId(categoryId, '分类ID'),
      introduction,
      makeProcess,
      price,
      updateId: validateId(userId, '用户ID')
    }

    const result = await sequelize.transaction(async (transaction) => {
      const where = { id: recipeId, familyId: currentFamilyId, status: 'normal' }
      const recipe = await recipeList.findOne({
        where,
        attributes: ['id'],
        raw: true,
        transaction,
        lock: transaction.LOCK.UPDATE
      })
      // 不区分外家庭与不存在，避免泄露其他家庭的菜谱信息。
      if (!recipe) {
        const error = new Error('菜谱不存在或不可编辑')
        error.status = 404
        throw error
      }

      const resourceOptions = { attributes: ['id'], raw: true, transaction, lock: transaction.LOCK.SHARE }
      const category = await recipeCategoryList.findOne({
        where: { id: params.categoryId, familyId: currentFamilyId, status: 'normal' },
        ...resourceOptions
      })
      if (!category) throw invalidParam('菜谱分类不存在或不属于当前家庭')

      const mainImage = await attachmentList.findOne({
        where: { id: params.mainImageId, familyId: currentFamilyId, status: 'normal' },
        ...resourceOptions
      })
      if (!mainImage) throw invalidParam('菜谱主图不存在或不属于当前家庭')

      // 批量更新不会触发 beforeUpdate，显式写入更新时间；不修改创建信息、家庭和上下架状态。
      await recipeList.update({ ...params, updateTime: Date.now() }, { where, transaction })
      return { id: recipeId, name: params.name }
    })

    // 提交后使当前家庭所有分页及分组菜单缓存失效，避免返回编辑前的数据。
    await invalidateRecipeCache(currentFamilyId)
    return result
  },
  /**
   * 获取菜谱详情
   * @param {Object} data 对象参数
   * @returns {Promise<Object|null>} 不存在时返回 null
   */
  getRecipeDetail: async (data = {}) => {
    const { familyId, id } = data
    const currentFamilyId = validateId(familyId, '家庭ID')
    const recipeId = validateId(id, '菜谱ID')
    const recipe = await recipeList.findOne({
      where: { id: recipeId, familyId: currentFamilyId, status: 'normal' },
      attributes: ['id', 'name', 'mainImageId', 'categoryId', 'introduction', 'makeProcess', 'isPublish', 'price'],
      raw: true
    })
    // 与其他详情接口保持一致，不暴露外家庭菜谱的存在性；下架菜谱仍可查看详情。
    if (!recipe) return null

    const [category, [recipeWithMainImage]] = await Promise.all([
      recipeCategoryList.findOne({
        where: { id: recipe.categoryId, familyId: currentFamilyId, status: 'normal' },
        attributes: ['name'],
        raw: true
      }),
      withMainImageUrls([recipe], currentFamilyId)
    ])
    const resBody = {
      id: recipe.id,
      name: recipe.name,
      mainImageId: recipe.mainImageId,
      mainImageUrl: recipeWithMainImage.mainImageUrl,
      categoryId: recipe.categoryId,
      categoryName: category?.name ?? '',
      introduction: recipe.introduction,
      makeProcess: recipe.makeProcess,
      isPublish: Boolean(recipe.isPublish),
      price: recipe.price
    }
    return resBody
  },
  /**
   * 删除菜谱
   * @param {Object} data 对象参数
   */
  deleteRecipe: async (data = {}) => {
    const { userId, familyId, recipeId } = data
    const ids = { userId: validateId(userId, '用户ID'), familyId: validateId(familyId, '家庭ID'), recipeId: validateId(recipeId, '菜谱ID') }
    const reject = (message, status) => {
      const error = new Error(message)
      error.status = status
      throw error
    }

    const result = await sequelize.transaction(async (transaction) => {
      // 与家庭写操作保持用户→家庭→成员的锁顺序，锁内重新确认身份和家庭状态。
      const options = { transaction, lock: transaction.LOCK.UPDATE }
      const user = await userList.findOne({ where: { id: ids.userId, status: 'normal' }, attributes: ['id'], ...options })
      if (!user) reject('用户不存在或已停用', 403)
      const family = await familyList.findOne({ where: { id: ids.familyId, status: 'normal', deleteTime: 0 }, attributes: ['id'], ...options })
      if (!family) reject('家庭不存在或不可用', 403)
      const member = await familyUserMap.findOne({ where: { familyId: ids.familyId, userId: ids.userId }, attributes: ['role'], ...options })
      if (!member || !['admin', 'member'].includes(member.role)) reject('无权访问该家庭', 403)

      const where = { id: ids.recipeId, familyId: ids.familyId, status: 'normal' }
      const recipe = await recipeList.findOne({ where, attributes: ['id', 'name', 'createId'], ...options })
      // 外家庭、已删除与不存在使用相同提示，不泄露其他家庭的数据。
      if (!recipe) reject('菜谱不存在或已删除', 404)
      if (Number(recipe.createId) !== ids.userId) reject('仅菜谱创建人可删除菜谱', 403)

      // 排他锁与编辑、下单的锁配合；仅删除菜谱，保留分类、订单快照及所有附件。
      const deleteTime = Date.now()
      const affected = await recipeList.destroy({ where, transaction })
      if (affected !== 1) reject('菜谱状态已改变，请刷新后重试', 409)
      return { id: ids.recipeId, name: recipe.name, deleteTime }
    })

    // 仅在数据库提交后失效当前家庭全部分页和分组缓存，沿用 Redis 失败降级及 TTL 兜底。
    await invalidateRecipeCache(ids.familyId)
    return result
  }
}

module.exports = recipeService
