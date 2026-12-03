// 菜品管理
const express = require('express')
const router = express.Router()
const familyAuthMiddleware = require('@/middlewares/familyAuthMiddleware')
const validateMiddleware = require('@/middlewares/validateMiddleware')
const dishValidation = require('@/validations/modules/food/dish')
const dishController = require('@/controllers/modules/foodMenu/dish')
const { getDishList, getDishGroupList, createDish } = dishController

// 登录身份由全局路由校验；所有菜品接口还必须校验当前家庭成员身份。
router.use(familyAuthMiddleware)

// 获取菜品列表
router.get('/getList', validateMiddleware(dishValidation.getList), getDishList)

// 获取菜品列表(按菜品分类分组)
router.get('/getList/byGroup', validateMiddleware(dishValidation.getGroupList), getDishGroupList)

// 创建菜品
router.post('/create', validateMiddleware(dishValidation.create), createDish)

module.exports = router
