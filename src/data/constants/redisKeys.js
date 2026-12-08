const redisKeys = {
  kitchen: {
    recipeCategory: {
      list: (familyId) => `kitchen:recipeCategory:list:family_${familyId}`
    },
    recipe: {
      list: (familyId, page, pageSize) => `kitchen:recipe:list:family_${familyId}:page_${page}:size_${pageSize}`,
      listPattern: (familyId) => `kitchen:recipe:list:family_${familyId}:page_*:size_*`,
      groupList: (familyId) => `kitchen:recipe:groupList:family_${familyId}`
    }
  },

  family: {
    // memberList: (familyId) => `family:member:list:${familyId}`,
    detail: (familyId) => `family:detail:family_${familyId}`
  }
}

module.exports = redisKeys
