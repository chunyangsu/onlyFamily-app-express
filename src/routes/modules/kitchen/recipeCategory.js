// 菜品分类管理
const express = require('express')
const router = express.Router()
const recipeCategoryController = require('@/controllers/modules/kitchen/recipeCategory')
const familyAuthMiddleware = require('@/middlewares/familyAuthMiddleware')
const validateMiddleware = require('@/middlewares/validateMiddleware')
const recipeCategoryValidation = require('@/validations/modules/kitchen/recipeCategory')
const { getRecipeCategoryList, createRecipeCategory } = recipeCategoryController

// 登录鉴权由 routes/index.js 统一执行；分类接口额外要求属于当前家庭。
router.use(familyAuthMiddleware)

// 获取菜品分类列表
router.get('/getList', validateMiddleware(recipeCategoryValidation.getList), getRecipeCategoryList)

// 创建菜品分类
router.post('/create', validateMiddleware(recipeCategoryValidation.create), createRecipeCategory)

module.exports = router
