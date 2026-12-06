// 菜品分类管理
const express = require('express')
const router = express.Router()
const dishCategoryController = require('@/controllers/modules/kitchen/dishCategory')
const familyAuthMiddleware = require('@/middlewares/familyAuthMiddleware')
const validateMiddleware = require('@/middlewares/validateMiddleware')
const dishCategoryValidation = require('@/validations/modules/kitchen/dishCategory')
const { getDishCategoryList, createDishCategory } = dishCategoryController

// 登录鉴权由 routes/index.js 统一执行；分类接口额外要求属于当前家庭。
router.use(familyAuthMiddleware)

// 获取菜品分类列表
router.get('/getList', validateMiddleware(dishCategoryValidation.getList), getDishCategoryList)

// 创建菜品分类
router.post('/create', validateMiddleware(dishCategoryValidation.create), createDishCategory)

module.exports = router
