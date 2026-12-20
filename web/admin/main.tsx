import {createElement} from 'react'
import {createRoot} from 'react-dom/client'
import {Admin} from './Admin'
import type {Data} from './model'

export function mount(app:HTMLElement,initial?:Data){
 createRoot(app).render(createElement(Admin,{initial}))
}
const app=document.getElementById('app')
if(app)mount(app)
