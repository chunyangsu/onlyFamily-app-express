/**
 * Redis 缓存时间配置
 * 单位：秒
 */
const redisTTL = {
  // 短期缓存：5分钟
  short: 300,
  // 中期缓存：30分钟
  medium: 1800,
  // 长期缓存：12小时
  long: 43200
}

module.exports = redisTTL
