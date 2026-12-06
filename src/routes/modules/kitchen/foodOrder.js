// 食物订单管理
const express = require('express')
const router = express.Router()
const foodOrderController = require('@/controllers/modules/kitchen/foodOrder')
const familyAuthMiddleware = require('@/middlewares/familyAuthMiddleware')
const validateMiddleware = require('@/middlewares/validateMiddleware')
const foodOrderValidation = require('@/validations/modules/kitchen/foodOrder')
const { getFoodOrderList, createFoodOrder, getFoodOrderDetail } = foodOrderController

router.use(familyAuthMiddleware)

// 获取食物订单列表
router.get('/getList', validateMiddleware(foodOrderValidation.getList), getFoodOrderList)

// 创建食物订单
router.post('/create', validateMiddleware(foodOrderValidation.create), createFoodOrder)

// 获取食物订单详情
router.get('/getDetail/:id', validateMiddleware(foodOrderValidation.getDetail), getFoodOrderDetail)

module.exports = router
