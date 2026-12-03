const { Op } = require('sequelize')
const { attachmentList, sequelize } = require('@/models')
const { getSignedOssUrl } = require('@/config/oss')

const attachmentService = {
  /**
   * 获取附件列表
   * options.familyId 可选；传入时仅查询该家庭的正常附件，其他调用保持原有行为。
   */
  getAttachmentList: async (idArr, options = {}) => {
    const where = {}
    if (options.familyId !== undefined) {
      const familyId = options.familyId
      if (!['string', 'number'].includes(typeof familyId) || !/^[1-9]\d*$/.test(String(familyId)) || !Number.isSafeInteger(Number(familyId)) || Number(familyId) > 2147483647) {
        const error = new Error('家庭ID必须为有效正整数')
        error.status = 400
        throw error
      }
      where.familyId = Number(familyId)
      where.status = 'normal'
    }
    // 去重，避免重复查询；后续仍可按原始 ids 顺序组装
    const tempIdArr = [...new Set(idArr)]

    const attachments = await attachmentList.findAll({
      where: {
        ...where,
        id: {
          [Op.in]: tempIdArr
        }
      },
      attributes: ['id', 'objectKey', 'module', 'moduleType'],
      raw: true
    })

    const attachmentMap = new Map(attachments.map((item) => [String(item.id), item]))

    const list = await Promise.all(
      idArr.map(async (id) => {
        const attachment = attachmentMap.get(String(id))

        // 不存在的 ID 返回 null，保留请求顺序
        if (!attachment) {
          return {
            id,
            objectKey: null,
            module: null,
            moduleType: null,
            url: null,
            expiresTime: null
          }
        }
        const { url, expiresTime } = await getSignedOssUrl(attachment.objectKey)
        return {
          id: attachment.id,
          objectKey: attachment.objectKey,
          module: attachment.module,
          moduleType: attachment.moduleType,
          url,
          expiresTime
        }
      })
    )

    return list
  },
  /**
   * 添加附件
   * @param {Object} data
   */
  addAttachment: async (data) => {
    // 开启事务
    return sequelize.transaction(async (transaction) => {
      const newDataArr = await attachmentList.bulkCreate(
        data.attachmentArr.map((item) => ({
          ...item,
          familyId: data.familyId,
          createId: data.userId
        })),
        {
          transaction,
          validate: true
        }
      )
      return newDataArr.map((item) => ({
        id: item.id,
        objectKey: item.objectKey
      }))
    })
  }
}

module.exports = attachmentService
