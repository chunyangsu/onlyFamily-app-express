const { userList, familyList, familyUserMap } = require('@/models')
const { fail } = require('@/utils/responseHandler')
const codeEnum = require('@/data/enum/code')

/**
 * 家庭鉴权：必须在 userAuthMiddleware 之后使用。
 * 仅用于以 family-id 请求头指定家庭的接口；路径中的家庭 ID 需要另行校验。
 */
const familyAuthMiddleware = async (req, res, next) => {
  try {
    const userId = req.user?.id
    const validId = (value) => ['string', 'number'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) <= 2147483647
    if (!validId(userId)) {
      return fail(res, '请先登录', 401, codeEnum.unauthorized)
    }

    const familyId = req.headers['family-id']
    if (!validId(familyId)) {
      return fail(res, 'family-id 必须为有效正整数', 400, codeEnum.paramInvalid)
    }

    const user = await userList.findOne({
      where: { id: Number(userId), status: 'normal' },
      attributes: ['id'],
      raw: true
    })
    if (!user) {
      return fail(res, '用户不存在或已停用', 403, codeEnum.accountDisabled)
    }

    const family = await familyList.findOne({
      where: { id: Number(familyId), status: 'normal', deleteTime: 0 },
      attributes: ['id', 'name'],
      raw: true
    })
    if (!family) {
      return fail(res, '家庭不存在或不可用', 403)
    }

    const member = await familyUserMap.findOne({
      where: { familyId: Number(familyId), userId: Number(userId) },
      attributes: ['id', 'familyId', 'userId', 'role'],
      raw: true
    })
    if (!member || !['admin', 'member'].includes(member.role)) {
      return fail(res, '无权访问该家庭', 403)
    }

    // 下游使用经过校验的家庭上下文，不直接信任客户端请求头。
    req.family = { id: Number(family.id), name: family.name }
    req.familyMember = member
    return next()
  } catch (error) {
    return next(error)
  }
}

module.exports = familyAuthMiddleware
