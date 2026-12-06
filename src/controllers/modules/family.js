const familyService = require('@/services/modules/family')
// 引入：封装的异步处理工具
const asyncHandler = require('@/utils/asyncHandler')
// 引入：封装的统一响应工具
const { success } = require('@/utils/responseHandler')
// const codeEnum = require('@/data/enum/code')

const familyController = {
  /**
   * 获取家庭列表
   */
  getFamilyList: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const list = await familyService.getFamilyList(userId)
    success(res, list)
  }),

  /**
   * 创建家庭
   */
  createFamily: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const { name, introduction } = req.validated.body

    const params = {
      userId,
      name,
      introduction
    }
    // 调用service中的方法
    const newData = await familyService.createFamily(params)
    success(res, newData)
  }),
  /**
   * 获取家庭详情
   */
  getFamilyDetail: asyncHandler(async (req, res) => {
    const { id } = req.params
    const response = await familyService.getFamilyDetail(id)
    success(res, response)
  }),
  /**
   * 获取家庭成员列表
   */
  getFamilyMemberList: asyncHandler(async (req, res) => {
    const { id } = req.params
    const response = await familyService.getFamilyMemberList(id)
    success(res, response)
  }),
  /**
   * 更新家庭头像
   */
  updateFamilyAvatar: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.headers['family-id']
    const { avatarId } = req.validated.body

    const params = {
      userId,
      familyId,
      avatarId
    }
    // 调用service中的方法
    const resBody = await familyService.updateFamilyAvatar(params)
    success(res, resBody)
  }),

  /**
   * 创建邀请码
   */
  createInvitationCode: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.validated.headers['family-id']
    // 调用service中的方法
    const params = {
      userId,
      familyId
    }
    const newData = await familyService.createInvitationCode(params)
    success(res, newData)
  }),
  /**
   * 获取邀请信息
   */
  getInvitationDetail: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const { invitationCode } = req.validated.body
    // 调用service中的方法
    const params = {
      userId,
      invitationCode
    }
    const newData = await familyService.getInvitationDetail(params)
    success(res, newData)
  }),
  /**
   * 加入家庭(使用邀请码)
   */
  joinFamily: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const { invitationCode } = req.validated.body
    // 调用service中的方法
    const params = {
      userId,
      invitationCode
    }
    const newData = await familyService.joinFamily(params)
    success(res, newData)
  }),
  /**
   * 删除家庭
   */
  deleteFamily: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.validated.params.id
    // 调用service中的方法
    const params = {
      userId,
      familyId
    }
    const newData = await familyService.deleteFamily(params)
    success(res, newData, '家庭删除成功')
  })
}

module.exports = familyController
