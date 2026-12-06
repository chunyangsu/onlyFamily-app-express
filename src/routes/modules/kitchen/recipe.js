// 菜品管理
const express = require('express')
const router = express.Router()
const familyAuthMiddleware = require('@/middlewares/familyAuthMiddleware')
const validateMiddleware = require('@/middlewares/validateMiddleware')
const recipeValidation = require('@/validations/modules/kitchen/recipe')
const recipeController = require('@/controllers/modules/kitchen/recipe')
const { getRecipeList, getFoodMenuList, createRecipe } = recipeController

// 登录身份由全局路由校验；所有菜品接口还必须校验当前家庭成员身份
router.use(familyAuthMiddleware)

// 获取菜谱列表
router.get('/getList', validateMiddleware(recipeValidation.getList), getRecipeList)

// 获取菜单列表
router.get('/getFoodMenuList', validateMiddleware(recipeValidation.getFoodMenuList), getFoodMenuList)

// 创建菜谱
router.post('/create', validateMiddleware(recipeValidation.create), createRecipe)

module.exports = router
