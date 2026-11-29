// const env = require('@/config/env')

// const nodeEnv = env.app.nodeEnv === 'development' ? 'dev' : 'prod'

const redisKeys = {
  food: {
    dishCategory: {
      list: (familyId) => `food:dishCategory:list:${familyId}`
    }
  },

  family: {
    // memberList: (familyId) => `family:member:list:${familyId}`,
    detail: (familyId) => `family:detail:${familyId}`
  }
}

module.exports = redisKeys
