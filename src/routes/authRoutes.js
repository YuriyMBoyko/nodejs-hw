import { Router } from 'express';
import { celebrate } from 'celebrate';
import {
  registerUser,
  loginUser,
  logoutUser,
  refreshUserSession,
  requestResetEmail,
  resetPassword
} from '../controllers/authController.js';
import {
  registerUserSchema,
  loginUserSchema,
  requestResetEmailSchema,
  resetPasswordSchema
} from '../validations/authValidation.js';

const router = Router();

// register User
router.post('/auth/register', celebrate(registerUserSchema), registerUser);

// login User
router.post('/auth/login', celebrate(loginUserSchema), loginUser);

// logout User
router.post('/auth/logout', logoutUser);

// refresh User
router.post('/auth/refresh', refreshUserSession);

router.post('/auth/request-reset-email', celebrate(requestResetEmailSchema), requestResetEmail);

router.post('/auth/reset-password', celebrate(resetPasswordSchema), resetPassword);

export default router;
