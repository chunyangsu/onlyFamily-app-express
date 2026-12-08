const { Op, QueryTypes } = require('sequelize')
const redisKeys = require('../data/constants/redisKeys')

const TEMPLATE_FAMILY_ID = 1

// 使用数据库的字符串比较规则判断同名，与 (familyId, name) 唯一索引保持一致。
const findMissingCategories = (sequelize, familyId, transaction) =>
  sequelize.query(
    'SELECT t.`name`, t.`status` FROM `recipe_category_list` t ' +
      'WHERE t.`familyId` = :templateFamilyId AND NOT EXISTS (' +
      'SELECT 1 FROM `recipe_category_list` c WHERE c.`familyId` = :familyId AND c.`name` = t.`name`) ' +
      'ORDER BY t.`id` ASC',
    { replacements: { templateFamilyId: TEMPLATE_FAMILY_ID, familyId }, type: QueryTypes.SELECT, transaction }
  )

/**
 * 补齐未删除家庭缺少的模板分类。默认只预览；每个家庭单独提交，可重复执行。
 * clearFamilyCache 必须在提交后调用；缓存失败不会回滚已提交的数据库记录。
 */
const backfillFamilyDishCategories = async ({ models, execute = false, clearFamilyCache, logger = console }) => {
  const { sequelize, familyList, recipeCategoryList } = models
  if (execute && typeof clearFamilyCache !== 'function') throw new Error('执行模式必须提供家庭缓存清理方法')
  const templates = await recipeCategoryList.findAll({
    where: { familyId: TEMPLATE_FAMILY_ID },
    attributes: ['name', 'status'],
    order: [['id', 'ASC']],
    raw: true
  })
  if (!templates.length) throw new Error('默认菜品分类未配置，请先为家庭1配置分类')

  const families = await familyList.findAll({
    where: { id: { [Op.ne]: TEMPLATE_FAMILY_ID }, deleteTime: 0 },
    attributes: ['id', 'createId'],
    order: [['id', 'ASC']],
    raw: true
  })
  const summary = { mode: execute ? 'execute' : 'dry-run', total: families.length, changed: 0, skipped: 0, categories: 0, failed: [], cacheFailed: [] }
  logger.log(`模式：${summary.mode}；模板分类：${templates.length}；待检查家庭：${families.length}`)

  const processFamily = async (family, transaction) => {
    if (execute) {
      // 多个补齐进程处理同一家庭时串行执行；重新检查是否已被删除。
      family = await familyList.findOne({
        where: { id: family.id, deleteTime: 0 },
        attributes: ['id', 'createId'],
        transaction,
        lock: transaction.LOCK.UPDATE,
        raw: true
      })
      if (!family) return { deleted: true, names: [] }
    }
    const missing = await findMissingCategories(sequelize, family.id, transaction)
    if (!missing.length) return { names: [] }
    const createId = Number(family.createId)
    if (!Number.isInteger(createId) || createId < 1 || createId > 2147483647) {
      throw new Error(`家庭创建者ID无效：${family.createId}，请先修复 family_list.createId`)
    }
    if (execute) {
      const createTime = Date.now()
      await recipeCategoryList.bulkCreate(
        missing.map(({ name, status }) => ({
          familyId: family.id,
          name,
          status,
          createId,
          createTime,
          updateId: 0,
          updateTime: 0
        })),
        { transaction, validate: true }
      )
    }
    return { names: missing.map(({ name }) => name) }
  }

  for (const family of families) {
    let result
    try {
      result = execute ? await sequelize.transaction((transaction) => processFamily(family, transaction)) : await processFamily(family)
    } catch (error) {
      summary.failed.push({ familyId: family.id, message: error.message })
      logger.error(`家庭 ${family.id} 处理失败${execute ? '（该家庭事务已回滚）' : ''}：${error.message}`)
      continue
    }
    if (result.names.length) {
      summary.changed++
      summary.categories += result.names.length
      logger.log(`家庭 ${family.id} ${execute ? '已新增' : '预计新增'} ${result.names.length} 个分类：${JSON.stringify(result.names)}`)
    } else {
      summary.skipped++
      logger.log(`家庭 ${family.id} 跳过：${result.deleted ? '已删除或不存在' : '分类已齐全'}`)
    }

    if (execute && !result.deleted) {
      try {
        // 已齐全的家庭也清理，确保上次数据库成功、缓存失败后重跑能够恢复。
        await clearFamilyCache(family.id)
      } catch (error) {
        summary.cacheFailed.push({ familyId: family.id, message: error.message })
        logger.error(`家庭 ${family.id} 数据库已提交，但缓存清理失败，请重跑脚本：${error.message}`)
      }
    }
  }
  logger.log(`处理汇总：${JSON.stringify(summary)}`)
  return summary
}

const help = `历史家庭菜品分类补齐（在项目根目录执行）
  pnpm run db:backfill-dish-categories:dev            开发环境预览
  pnpm run db:backfill-dish-categories:dev --execute  开发环境执行
  pnpm run db:backfill-dish-categories:prod           生产环境预览
  pnpm run db:backfill-dish-categories:prod --execute  生产环境执行

默认 --dry-run，只读数据库，不连接 Redis。--execute 才会插入数据。
缓存清理遵循 env.redis.enabled：当前仅开发环境连接并清理 Redis，生产环境跳过。
排除家庭1及已删除家庭；包含停用但未删除家庭；复制全部分类状态，只补缺失名称。
重复执行不会覆盖已有分类；创建者取家庭 createId，无效时报告失败，继续处理其他家庭。
数据库或缓存存在失败时退出码为1。缓存失败时数据库已提交，修复连接后重跑即可。
模板为空时终止。执行期间请勿修改模板分类；不处理菜品及其分类引用。`

const main = async (args = process.argv.slice(2)) => {
  const options = args.filter((arg) => arg !== '--')
  if (options.includes('--help')) {
    console.log(help)
    return
  }
  if (options.some((arg) => !['--execute', '--dry-run'].includes(arg)) || (options.includes('--execute') && options.includes('--dry-run'))) {
    throw new Error(`参数无效或冲突，请使用 --help 查看用法`)
  }
  const execute = options.includes('--execute')
  require('module-alias/register')
  const env = require('@/config/env')
  const models = require('@/models')
  let redisClient
  try {
    console.log(`环境：${env.app.nodeEnv}；数据库：${env.database.host}:${env.database.port}/${env.database.name}`)
    await models.sequelize.authenticate()
    if (execute && !env.redis.enabled) {
      console.log('[Redis] Disabled，跳过连接及缓存清理')
    }
    if (execute && env.redis.enabled) {
      const { createClient } = require('redis')
      // 独立维护脚本不无限重连，也不把失败命令留到以后执行。
      redisClient = createClient({
        disableOfflineQueue: true,
        socket: { host: env.redis.host, port: env.redis.port, connectTimeout: 3000, reconnectStrategy: false },
        password: env.redis.password,
        database: env.redis.database
      })
      redisClient.on('error', (error) => console.error(`Redis连接错误：${error.message}`))
      try {
        await redisClient.connect()
      } catch (error) {
        console.error(`Redis连接失败，继续补齐数据库，缓存失败会单独记录：${error.message}`)
      }
    }
    const clearFamilyCache = async (familyId) => {
      if (!env.redis.enabled) return
      if (!redisClient.isReady) throw new Error('Redis未就绪')
      const controller = new AbortController()
      let timer
      try {
        await Promise.race([
          redisClient.withAbortSignal(controller.signal).del([redisKeys.kitchen.recipeCategory.list(familyId), redisKeys.kitchen.recipe.groupList(familyId)]),
          new Promise((resolve, reject) => {
            timer = setTimeout(() => {
              reject(new Error('Redis清理缓存超时'))
              controller.abort()
            }, 1000)
          })
        ])
      } finally {
        clearTimeout(timer)
      }
    }
    const summary = await backfillFamilyDishCategories({ models, execute, clearFamilyCache })
    if (summary.failed.length || summary.cacheFailed.length) process.exitCode = 1
  } finally {
    if (redisClient?.isOpen) redisClient.destroy()
    await models.sequelize.close()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`补齐菜品分类失败：${error.message}`)
    process.exitCode = 1
  })
}

module.exports = { backfillFamilyDishCategories, main }
