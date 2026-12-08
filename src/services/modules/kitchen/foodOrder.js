const { recipeCategoryList, recipeList, foodOrderList, foodOrderDetails, familyUserMap, attachmentList, sequelize } = require('@/models')
const { generateFoodOrderCode } = require('@/utils/codeRule')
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

const orderAttributes = ['id', 'code', 'progress', 'remark', 'createId', 'createTime']
// 明细只通过已按家庭限定的订单加载，不提供按明细ID独立访问的入口。
const detailInclude = () => [
  {
    model: foodOrderDetails,
    as: 'dishArr',
    attributes: [['recipeId', 'id'], ['recipeName', 'name'], ['recipeMainImageId', 'mainImageId'], 'price', 'num']
  }
]

const withRelatedData = async (orders, familyId) => {
  const createIds = [...new Set(orders.map((order) => order.createId))]
  const members = createIds.length
    ? await familyUserMap.findAll({
        where: { familyId, userId: createIds },
        attributes: ['userId', 'nickname', 'userAvatarId'],
        raw: true
      })
    : []
  const memberMap = new Map(members.map((member) => [String(member.userId), member]))
  const attachmentIds = [
    ...new Set([...orders.flatMap((order) => order.dishArr.map((dish) => dish.mainImageId)), ...members.map((member) => member.userAvatarId)].filter((id) => Number(id) > 0).map(String))
  ]
  // 历史错误引用的外家庭图片和头像也不得生成签名URL。
  const attachments = attachmentIds.length ? await getAttachmentList(attachmentIds, { familyId }) : []
  const attachmentMap = new Map(attachments.map((attachment) => [String(attachment.id), attachment]))
  return orders.map((data) => {
    const member = memberMap.get(String(data.createId))
    const avatarId = member?.userAvatarId || 0
    const avatar = attachmentMap.get(String(avatarId))
    return {
      ...data,
      createUser: {
        id: data.createId,
        nickname: member?.nickname || '',
        avatarId,
        avatarUrl: avatar?.url || '',
        expiresTime: avatar?.url ? (avatar.expiresTime ?? null) : null
      },
      dishArr: data.dishArr.map((dish) => {
        const image = attachmentMap.get(String(dish.mainImageId))
        return { ...dish, mainImageUrl: image?.url ?? '', expiresTime: image?.url ? (image.expiresTime ?? null) : null }
      })
    }
  })
}

const foodOrderService = {
  /**
   *
   * @param {*} data familyId、createId
   * @returns
   */
  getFoodOrderList: async (data = {}) => {
    const { familyId, createId } = data || {}
    const currentFamilyId = validateId(familyId, '家庭ID')
    const where = { familyId: currentFamilyId, status: ['normal', 'cancelled'] }
    if (Number(createId) > 0) where.createId = validateId(createId, '创建人ID')
    const list = await foodOrderList.findAll({
      // 取消订单仍是家庭历史，软删除的订单不返回。
      where,
      attributes: orderAttributes,
      include: detailInclude(),
      order: [
        ['createTime', 'DESC'],
        ['id', 'DESC']
      ]
    })
    return withRelatedData(
      list.map((item) => item.toJSON()),
      currentFamilyId
    )
  },

  createFoodOrder: async (data = {}) => {
    const familyId = validateId(data.familyId, '家庭ID')
    const userId = validateId(data.userId, '用户ID')
    if (!Array.isArray(data.dishArr) || !data.dishArr.length) throw invalidParam('菜品不能为空')
    const dishArr = data.dishArr.map((item) => ({ id: validateId(item?.id, '菜品ID'), num: validateId(item?.num, '菜品数量') }))
    if (new Set(dishArr.map((item) => item.id)).size !== dishArr.length) throw invalidParam('菜品不能重复提交')
    const remark = data.remark === undefined ? '' : data.remark
    if (typeof remark !== 'string' || remark.trim().length > 255) throw invalidParam('订单备注必须为不超过255个字符的字符串')

    return sequelize.transaction(async (transaction) => {
      // 加共享锁，避免校验后、快照落库前菜品或关联资源被改动。
      const readOptions = { transaction, lock: transaction.LOCK.SHARE }
      const dishes = await recipeList.findAll({
        where: { id: dishArr.map((item) => item.id), familyId, status: 'normal', isPublish: true },
        attributes: ['id', 'name', 'mainImageId', 'categoryId', 'price'],
        ...readOptions
      })
      if (dishes.length !== dishArr.length) throw invalidParam('存在不存在、不可下单或不属于当前家庭的菜品')
      const dishMap = new Map(dishes.map((dish) => [String(dish.id), dish]))
      const categoryIds = [...new Set(dishes.map((dish) => dish.categoryId))]
      const categories = await recipeCategoryList.findAll({
        where: { id: categoryIds, familyId, status: 'normal' },
        attributes: ['id', 'name'],
        ...readOptions
      })
      if (categories.length !== categoryIds.length) throw invalidParam('存在不可用或不属于当前家庭的菜品分类')
      const categoryMap = new Map(categories.map((category) => [String(category.id), category.name]))
      const imageIds = [...new Set(dishes.map((dish) => dish.mainImageId).filter((id) => Number(id) > 0))]
      if (imageIds.length) {
        const images = await attachmentList.findAll({
          where: { id: imageIds, familyId, status: 'normal' },
          attributes: ['id'],
          ...readOptions
        })
        if (images.length !== imageIds.length) throw invalidParam('存在不可用或不属于当前家庭的菜品主图')
      }

      const masterResult = await foodOrderList.create({ familyId, code: '', remark: remark.trim(), createId: userId }, { transaction })
      const code = generateFoodOrderCode(masterResult.id)
      await foodOrderList.update({ code }, { where: { id: masterResult.id, familyId }, transaction })
      await foodOrderDetails.bulkCreate(
        dishArr.map((item) => {
          const dish = dishMap.get(String(item.id))
          return {
            foodOrderId: masterResult.id,
            recipeId: dish.id,
            recipeName: dish.name,
            recipeMainImageId: dish.mainImageId,
            recipeCategoryId: dish.categoryId,
            recipeCategoryName: categoryMap.get(String(dish.categoryId)),
            price: dish.price,
            num: item.num,
            createId: userId
          }
        }),
        { transaction, validate: true }
      )
      return { id: masterResult.id, code }
    })
  },

  getFoodOrderDetail: async (data = {}) => {
    const familyId = validateId(data.familyId, '家庭ID')
    const id = validateId(data.id, '订单ID')
    const order = await foodOrderList.findOne({
      where: { id, familyId, status: ['normal', 'cancelled'] },
      attributes: orderAttributes,
      include: detailInclude()
    })
    // 外家庭订单与不存在订单行为一致，不暴露其存在性。
    if (!order) return null
    const [result] = await withRelatedData([order.toJSON()], familyId)
    return result
  }
}

module.exports = foodOrderService
