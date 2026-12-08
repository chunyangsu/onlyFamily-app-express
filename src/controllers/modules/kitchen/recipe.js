const recipeService = require('@/services/modules/kitchen/recipe')
// 引入：封装的异步处理工具
const asyncHandler = require('@/utils/asyncHandler')
// 引入：封装的统一响应工具
const { success } = require('@/utils/responseHandler')
const { LOG_MODULE } = require('@/logger/constants')
const { logBusinessEvent } = require('@/logger/businessLogger')

const recipeController = {
  /**
   * 获取菜谱列表
   */
  getRecipeList: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { createId, name, categoryIds, page, pageSize } = req.validated.query
    const query = {
      familyId,
      createId,
      name,
      categoryIds,
      page,
      pageSize
    }
    const list = await recipeService.getRecipeList(query)
    success(res, list)
  }),

  /**
   * 获取菜单列表
   */
  getFoodMenuList: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { name, categoryIds } = req.validated.query
    const query = {
      familyId,
      name,
      categoryIds
    }
    const list = await recipeService.getFoodMenuList(query)
    success(res, list)
  }),
  /**
   * 新建菜谱
   */
  createRecipe: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const { name, mainImageId, categoryId, introduction, makeProcess, price } = req.validated.body

    const params = {
      userId,
      familyId,
      name,
      mainImageId,
      categoryId,
      introduction,
      makeProcess,
      price
    }
    // 调用service中的方法
    const resBody = await recipeService.createRecipe(params)

    // 业务操作成功后记录日志
    logBusinessEvent({
      req,
      module: LOG_MODULE.RECIPE,
      action: 'create',
      familyId: familyId,
      targetId: resBody.id,
      message: '新建成功'
    })

    success(res, resBody)
  }),
  /**
   * 编辑菜谱
   */
  editRecipe: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const { id, name, mainImageId, categoryId, introduction, makeProcess, price } = req.validated.body

    const params = {
      userId,
      familyId,
      id,
      name,
      mainImageId,
      categoryId,
      introduction,
      makeProcess,
      price
    }
    // 调用service中的方法
    const resBody = await recipeService.editRecipe(params)

    // 业务操作成功后记录日志
    logBusinessEvent({
      req,
      module: LOG_MODULE.RECIPE,
      action: 'update',
      familyId: familyId,
      targetId: resBody.id,
      message: '编辑成功'
    })

    success(res, resBody)
  }),
  /**
   * 获取菜谱详情
   */
  getRecipeDetail: asyncHandler(async (req, res) => {
    const familyId = req.family.id
    const { id } = req.validated.params
    const params = {
      familyId,
      id
    }
    const response = await recipeService.getRecipeDetail(params)
    success(res, response)
  }),
  /**
   * 删除菜谱
   */
  deleteRecipe: asyncHandler(async (req, res) => {
    const userId = req.user.id
    const familyId = req.family.id
    const recipeId = req.validated.params.id

    const params = {
      userId,
      familyId,
      recipeId
    }
    // 调用service中的方法
    const resBody = await recipeService.deleteRecipe(params)

    // 业务操作成功后记录日志
    logBusinessEvent({
      req,
      module: LOG_MODULE.RECIPE,
      action: 'delete',
      familyId,
      targetId: resBody.id,
      message: `删除菜谱成功，名称：${resBody.name}，删除时间：${resBody.deleteTime}`
    })

    success(res, { id: resBody.id })
  })
}

module.exports = recipeController
