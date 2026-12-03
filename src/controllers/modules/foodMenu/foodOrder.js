const foodOrderService = require('@/services/modules/foodMenu/foodOrder')
// 引入：封装的异步处理工具
const asyncHandler = require('@/utils/asyncHandler')
// 引入：封装的统一响应工具
const { success } = require('@/utils/responseHandler')

const foodOrderController = {
  /**
   * 获取食物订单列表
   */
  getFoodOrderList: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { createId } = req.validated.query
    const params = {
      familyId,
      createId
    }
    const response = await foodOrderService.getFoodOrderList(params)
    success(res, response)
  }),

  /**
   * 新增食物订单
   */
  createFoodOrder: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const { dishArr, remark } = req.validated.body

    const params = {
      userId,
      familyId,
      dishArr,
      remark
    }
    // 调用service中的方法
    const response = await foodOrderService.createFoodOrder(params)
    success(res, response)
  }),
  /**
   * 获取食物订单详情
   */
  getFoodOrderDetail: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { id } = req.validated.params
    const params = {
      familyId,
      id
    }
    const response = await foodOrderService.getFoodOrderDetail(params)
    success(res, response)
  })
}

module.exports = foodOrderController
