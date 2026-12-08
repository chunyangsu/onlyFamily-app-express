const recipeCategoryService = require('@/services/modules/kitchen/recipeCategory')
// 引入：封装的异步处理工具
const asyncHandler = require('@/utils/asyncHandler')
// 引入：封装的统一响应工具
const { success } = require('@/utils/responseHandler')

const recipeCategoryController = {
  /**
   * 获取菜品分类列表
   */
  getRecipeCategoryList: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { name } = req.validated.query
    const params = {
      familyId,
      name
    }
    const list = await recipeCategoryService.getRecipeCategoryList(params)
    success(res, list)
  }),

  /**
   * 新增菜品分类
   */
  createRecipeCategory: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const { name } = req.validated.body
    const params = {
      userId,
      familyId,
      name
    }
    // 调用service中的方法
    const newData = await recipeCategoryService.createRecipeCategory(params)
    success(res, newData)
  })
}

module.exports = recipeCategoryController
