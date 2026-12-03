const dishCategoryService = require('@/services/modules/foodMenu/dishCategory')
// 引入：封装的异步处理工具
const asyncHandler = require('@/utils/asyncHandler')
// 引入：封装的统一响应工具
const { success } = require('@/utils/responseHandler')

const dishCategoryController = {
  /**
   * 获取菜品分类列表
   */
  getDishCategoryList: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { name } = req.validated.query
    const params = {
      familyId,
      name
    }
    const list = await dishCategoryService.getDishCategoryList(params)
    success(res, list)
  }),

  /**
   * 新增菜品分类
   */
  createDishCategory: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const { name } = req.validated.body
    const params = {
      userId,
      familyId,
      name
    }
    // 调用service中的方法
    const newData = await dishCategoryService.createDishCategory(params)
    success(res, newData)
  })
}

module.exports = dishCategoryController
