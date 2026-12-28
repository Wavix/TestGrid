import Joi from "joi"

export const standUpdateSchema = Joi.object().keys({
  is_smoke_test: Joi.boolean().strict().required()
})
