const redisKeys = {
  food: {
    dishCategory: {
      list: (familyId) => `food:dishCategory:list:family_${familyId}`
    },
    dish: {
      list: (familyId, page, pageSize) => `food:dish:list:family_${familyId}:page_${page}:size_${pageSize}`,
      listPattern: (familyId) => `food:dish:list:family_${familyId}:page_*:size_*`,
      groupList: (familyId) => `food:dish:groupList:family_${familyId}`
    }
  },

  family: {
    // memberList: (familyId) => `family:member:list:${familyId}`,
    detail: (familyId) => `family:detail:family_${familyId}`
  }
}

module.exports = redisKeys
